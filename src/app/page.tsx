'use client';

import { useState } from 'react';

export default function Home() {
  const [productName, setProductName] = useState('');
  const [targetAudience, setTargetAudience] = useState('');
  const [mainGoal, setMainGoal] = useState('');
  const [images, setImages] = useState<string[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [report, setReport] = useState('');

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const filesArray = Array.from(e.target.files);
      const base64Images: string[] = [];
      
      filesArray.forEach((file) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          base64Images.push(reader.result as string);
          if (base64Images.length === filesArray.length) {
            setImages(base64Images);
          }
        };
        reader.readAsDataURL(file);
      });
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setReport('');

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          product_name: productName,
          target_audience: targetAudience,
          main_goal: mainGoal,
          imageUrls: images,
        }),
      });

      const data = await response.json();
      if (data.report) {
        setReport(data.report);
      } else {
        setReport('Error: ' + (data.error || 'Failed to get report'));
      }
    } catch (error) {
      setReport('Error: Failed to connect to AI engine.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <main className="min-h-screen bg-gray-900 text-gray-100 p-8 font-sans">
      <div className="max-w-3xl mx-auto">
        <h1 className="text-4xl font-bold mb-2 text-transparent bg-clip-text bg-gradient-to-r from-blue-400 to-purple-500">
          AI Product Intelligence
        </h1>
        <p className="text-gray-400 mb-8">Upload your app screenshots. Let 3 AI personas brutally test your UX.</p>

        {!report && !isLoading && (
          <form onSubmit={handleSubmit} className="space-y-6 bg-gray-800 p-6 rounded-xl border border-gray-700">
            <div>
              <label className="block text-sm font-medium mb-2">Product Name</label>
              <input 
                type="text" 
                required
                className="w-full bg-gray-900 border border-gray-700 rounded-lg p-3 text-white focus:ring-2 focus:ring-blue-500 outline-none"
                placeholder="e.g., Nabjo Marketplace"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div>
                <label className="block text-sm font-medium mb-2">Target Audience</label>
                <input 
                  type="text" 
                  required
                  className="w-full bg-gray-900 border border-gray-700 rounded-lg p-3 text-white focus:ring-2 focus:ring-blue-500 outline-none"
                  placeholder="e.g., Skeptical Freelancers"
                  value={targetAudience}
                  onChange={(e) => setTargetAudience(e.target.value)}
                />
              </div>
              <div>
                <label className="block text-sm font-medium mb-2">Main Goal</label>
                <input 
                  type="text" 
                  required
                  className="w-full bg-gray-900 border border-gray-700 rounded-lg p-3 text-white focus:ring-2 focus:ring-blue-500 outline-none"
                  placeholder="e.g., Get them to click 'Free Trial'"
                  value={mainGoal}
                  onChange={(e) => setMainGoal(e.target.value)}
                />
              </div>
            </div>

            <div>
              <label className="block text-sm font-medium mb-2">Upload Screenshots (1 to 4 images)</label>
              <input 
                type="file" 
                accept="image/*" 
                multiple 
                required
                className="w-full text-sm text-gray-400 file:mr-4 file:py-2 file:px-4 file:rounded-lg file:border-0 file:bg-blue-600 file:text-white hover:file:bg-blue-700 cursor-pointer"
                onChange={handleImageUpload}
              />
              {images.length > 0 && (
                <p className="text-green-400 text-sm mt-2">{images.length} image(s) loaded and ready.</p>
              )}
            </div>

            <button 
              type="submit" 
              className="w-full bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-700 hover:to-purple-700 text-white font-bold py-3 px-6 rounded-lg transition-all transform hover:scale-[1.02]"
            >
              Run AI Persona Simulation 🚀
            </button>
          </form>
        )}

        {isLoading && (
          <div className="text-center py-20">
            <div className="inline-block animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-blue-500 mb-4"></div>
            <p className="text-xl text-gray-300">Simulating user behavior... This may take 15-30 seconds.</p>
          </div>
        )}

        {report && (
          <div className="bg-gray-800 p-6 rounded-xl border border-gray-700 mt-8">
            <h2 className="text-2xl font-bold mb-4 text-green-400">📊 AI Intelligence Report</h2>
            <div className="whitespace-pre-wrap text-gray-300 leading-relaxed font-mono text-sm">
              {report}
            </div>
            <button 
              onClick={() => { setReport(''); setImages([]); }}
              className="mt-6 text-blue-400 hover:text-blue-300 underline"
            >
              Test another product
            </button>
          </div>
        )}
      </div>
    </main>
  );
}