'use client';
import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';

const BUCKET = 'agency_logos'; // must match the bucket you created

export default function AgencySettings() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [agencyName, setAgencyName] = useState('');
  const [agencyLogo, setAgencyLogo] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    const load = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setLoading(false); return; }
      setUserId(user.id);
      const { data, error: err } = await supabase
        .from('agency_settings').select('*').eq('user_id', user.id).single();
      if (err && err.code !== 'PGRST116') setError('Could not load settings: ' + err.message);
      if (data) { setAgencyName(data.agency_name || ''); setAgencyLogo(data.agency_logo || null); }
      setLoading(false);
    };
    load();
  }, []);

  const handleUpload = async (file: File) => {
    if (!userId) return;
    if (!file.type.startsWith('image/')) { setError('Please choose an image file.'); return; }
    if (file.size > 2 * 1024 * 1024) { setError('Logo must be under 2MB.'); return; }
    setUploading(true); setError(''); setNotice('');
    try {
      const ext = file.name.split('.').pop() || 'png';
      const path = `logos/${userId}.${ext}?t=${Date.now()}`;
      const { error: upErr } = await supabase.storage
        .from(BUCKET).upload(path, file, { upsert: true, contentType: file.type });
      if (upErr) throw upErr;
      const { data: pub } = supabase.storage.from(BUCKET).getPublicUrl(path);
      setAgencyLogo(pub.publicUrl);
      setNotice('Logo uploaded. Hit Save to apply.');
    } catch (e: any) {
      setError('Upload failed: ' + (e?.message || 'Is the "' + BUCKET + '" bucket created and public?'));
    } finally { setUploading(false); }
  };

  const removeLogo = () => { setAgencyLogo(null); setNotice('Logo removed. Hit Save to apply.'); };

  const handleSave = async () => {
    if (!userId) return;
    setSaving(true); setError(''); setNotice('');
    const { error: err } = await supabase.from('agency_settings').upsert(
      { user_id: userId, agency_name: agencyName, agency_logo: agencyLogo, updated_at: new Date().toISOString() },
      { onConflict: 'user_id' }
    );
    if (err) setError('Save failed: ' + err.message);
    else setNotice('✅ Saved. Your branding now appears on the PDF report.');
    setSaving(false);
  };

  if (loading) return <div className="p-8 text-center text-slate-500">Loading settings...</div>;

  return (
    <div className="p-4 md:p-8 max-w-3xl mx-auto">
      <div className="mb-6">
        <h1 className="text-xl md:text-2xl font-bold text-slate-900">⚙️ Agency Settings</h1>
        <p className="text-slate-600 mt-1 text-sm">Branding used on your Consultant Brief PDF. Set once, applies to every report.</p>
      </div>

      {notice && <div className="mb-4 p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-sm font-medium">{notice}</div>}
      {error && <div className="mb-4 p-3 bg-red-50 border border-red-200 text-red-800 rounded-lg text-sm font-medium">{error}</div>}

      <div className="bg-white border border-slate-200 rounded-xl p-4 md:p-8 shadow-sm space-y-6">
        <div>
          <label className="text-xs font-bold text-slate-500 uppercase mb-2 block">Agency / Your Name</label>
          <input
            value={agencyName}
            onChange={e => setAgencyName(e.target.value)}
            placeholder="e.g. Nabjo Consulting"
            className="w-full px-4 py-2.5 border border-slate-200 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          />
          <p className="text-[11px] text-slate-400 mt-1">Appears as "Prepared By" on the PDF cover and footer.</p>
        </div>

        <div>
          <label className="text-xs font-bold text-slate-500 uppercase mb-2 block">Logo</label>
          <div className="flex items-center gap-4">
            <div className="w-20 h-20 rounded-lg border border-slate-200 bg-slate-50 flex items-center justify-center overflow-hidden flex-shrink-0">
              {agencyLogo ? <img src={agencyLogo} alt="logo" className="w-full h-full object-contain" /> : <span className="text-slate-300 text-2xl">+</span>}
            </div>
            <div className="flex-1">
              <label className="inline-block px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-bold rounded-lg cursor-pointer transition">
                {uploading ? 'Uploading...' : agencyLogo ? 'Replace Logo' : 'Upload Logo'}
                <input type="file" accept="image/*" className="hidden" disabled={uploading}
                  onChange={e => { const f = e.target.files?.[0]; if (f) handleUpload(f); e.target.value = ''; }} />
              </label>
              {agencyLogo && (
                <button onClick={removeLogo} className="ml-2 text-sm text-red-600 hover:text-red-700 font-medium">Remove</button>
              )}
              <p className="text-[11px] text-slate-400 mt-2">PNG or SVG, under 2MB. Shows top-left of the PDF cover.</p>
            </div>
          </div>
        </div>

        <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3">
          <p className="text-xs text-slate-400">Changes are private to your account.</p>
          <button onClick={handleSave} disabled={saving} className="px-6 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-bold rounded-lg transition disabled:opacity-50 shadow-sm">
            {saving ? 'Saving...' : '💾 Save Settings'}
          </button>
        </div>
      </div>
    </div>
  );
}