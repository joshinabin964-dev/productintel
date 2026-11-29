import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenerativeAI } from '@google/generative-ai';

const genAI = new GoogleGenerativeAI(process.env.GEMINI_API_KEY!);

export async function POST(req: NextRequest) {
  try {
    const { product_name, target_audience, main_goal, imageUrls } = await req.json();

    // Use Gemini 1.5 Flash for fast, free, multi-image vision analysis
    const model = genAI.getGenerativeModel({ model: "gemini-1.5-flash" });

    const prompt = `You are an elite Product Psychology Simulator. You are NOT a generic AI assistant. 
A founder has uploaded screenshots of their product flow. 
Product Name: ${product_name}
Target Audience: ${target_audience}
Main Goal: ${main_goal}

Simulate 3 distinct human personas walking through this flow. For EACH persona, provide:
1. **The 3-Second Blink:** Your immediate, raw reaction. Do you trust it?
2. **The Friction Point:** Where exactly do you hesitate, get confused, or feel annoyed?
3. **The Intent Score (1-10):** How likely are you to actually convert, and WHY?

Personas to simulate:
- Persona A: "The Skeptical Professional" (Hates jargon, looks for pricing immediately, values time).
- Persona B: "The Impulsive Scroller" (3-second attention span, hates long forms, needs instant gratification).
- Persona C: "The Technical Buyer" (Looks for security, logic, and clear value propositions).

Finally, output a "CEO Summary" with exactly 3 brutal, actionable fixes the founder must make to increase real-world conversion. Be harsh, specific, and highly accurate. Do not give generic praise.`;

    // Convert image URLs (base64 data URLs) to the format Gemini expects
    const imageParts = imageUrls.map((url: string) => {
      const base64Data = url.split(',')[1];
      const mimeType = url.split(';')[0].split(':')[1];
      return {
        inlineData: {
          data: base64Data,
          mimeType: mimeType,
        },
      };
    });

    const result = await model.generateContent([prompt, ...imageParts]);
    const response = await result.response;
    const text = response.text();

    return NextResponse.json({ report: text });
  } catch (error) {
    console.error("AI Analysis Error:", error);
    return NextResponse.json({ error: "Failed to analyze product" }, { status: 500 });
  }
}