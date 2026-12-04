'use client';

import { useState, useEffect } from 'react';
import { supabase } from '../../../lib/supabaseClient';

export default function TeamPage() {
  const [members, setMembers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('member');
  const [inviteStatus, setInviteStatus] = useState('');

  useEffect(() => {
    const loadTeam = async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) return;

      // 1. Get user's workspace_id
      const { data: profile } = await supabase.from('profiles').select('workspace_id').eq('id', user.id).single();
      if (!profile?.workspace_id) { setLoading(false); return; }

      // 2. Get all members of this workspace
      const { data: membersData } = await supabase
        .from('workspace_members')
        .select('user_id, role')
        .eq('workspace_id', profile.workspace_id);

      if (membersData && membersData.length > 0) {
        const userIds = membersData.map(m => m.user_id);
        
        // 3. Get their profile details
        const { data: profiles } = await supabase
          .from('profiles')
          .select('id, name')
          .in('id', userIds);

        // 4. Combine the data
        const combined = membersData.map(m => {
          const profile = profiles?.find(p => p.id === m.user_id);
          return {
            id: m.user_id,
            name: profile?.name || 'Unknown User',
            role: m.role
          };
        });
        setMembers(combined);
      }
      setLoading(false);
    };

    loadTeam();
  }, []);

  const handleInvite = (e: React.FormEvent) => {
    e.preventDefault();
    // 🔥 MVP: We show a success message. In V2, this will trigger an email via Resend/SendGrid.
    setInviteStatus(`Invite sent to ${inviteEmail}! (Email integration coming in V2)`);
    setInviteEmail('');
    setTimeout(() => setInviteStatus(''), 4000);
  };

  return (
    <div className="p-6 md:p-8 max-w-4xl mx-auto">
      <div className="mb-8">
        <h1 className="text-2xl font-bold text-slate-900">Team Members</h1>
        <p className="text-slate-600 mt-1">Manage who has access to your workspace and their permission levels.</p>
      </div>

      {/* Invite Section */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 mb-6">
        <h3 className="font-semibold text-slate-900 mb-4">Invite a team member</h3>
        <form onSubmit={handleInvite} className="flex flex-col md:flex-row gap-3">
          <input 
            type="email" 
            value={inviteEmail} 
            onChange={(e) => setInviteEmail(e.target.value)} 
            placeholder="colleague@company.com" 
            required
            className="flex-1 px-3.5 py-2.5 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/20" 
          />
          <select 
            value={inviteRole} 
            onChange={(e) => setInviteRole(e.target.value)}
            className="px-3.5 py-2.5 border border-slate-200 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
          >
            <option value="admin">Admin</option>
            <option value="member">Member</option>
            <option value="viewer">Viewer</option>
          </select>
          <button type="submit" className="bg-slate-900 hover:bg-slate-800 text-white font-medium px-6 py-2.5 rounded-lg transition whitespace-nowrap">
            Send Invite
          </button>
        </form>
        {inviteStatus && (
          <div className="mt-3 p-3 bg-emerald-50 border border-emerald-200 rounded-lg text-sm text-emerald-700">
            {inviteStatus}
          </div>
        )}
      </div>

      {/* Members List */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 bg-slate-50">
          <h3 className="font-semibold text-slate-900">Current Members ({members.length})</h3>
        </div>
        
        {loading ? (
          <div className="p-8 text-center text-slate-500">Loading team...</div>
        ) : (
          <div className="divide-y divide-slate-100">
            {members.map((member) => (
              <div key={member.id} className="px-6 py-4 flex items-center justify-between hover:bg-slate-50 transition">
                <div className="flex items-center gap-4">
                  <div className="w-10 h-10 rounded-full bg-gradient-to-br from-indigo-500 to-purple-500 flex items-center justify-center text-white font-bold text-sm">
                    {member.name[0]?.toUpperCase() || 'U'}
                  </div>
                  <div>
                    <div className="font-medium text-slate-900">{member.name}</div>
                    <div className="text-xs text-slate-500">{member.id === 'your-user-id-here' ? 'You' : 'Member'}</div> 
                  </div>
                </div>
                <span className={`px-3 py-1 rounded-full text-xs font-bold uppercase border ${
                  member.role === 'admin' ? 'bg-indigo-50 text-indigo-700 border-indigo-200' :
                  member.role === 'viewer' ? 'bg-slate-50 text-slate-600 border-slate-200' :
                  'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}>
                  {member.role}
                </span>
              </div>
            ))}
            {members.length === 0 && (
              <div className="p-8 text-center text-slate-500">No members found in this workspace.</div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}