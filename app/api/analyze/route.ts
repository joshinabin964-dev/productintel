import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  try {
    const { product_name, target_audience, main_goal, imageUrls } = await req.json();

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

    // Format images for the OpenAI-compatible vision format
    const imageContent = imageUrls.map((url: string) => {
      return {
        type: "image_url",
        image_url: {
          url: url, // Base64 data URLs work perfectly here
        },
      };
    });

    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${process.env.OPENROUTER_API_KEY}`,
        "HTTP-Referer": "http://localhost:3000", // Required by OpenRouter
        "X-Title": "Product Intel", // Required by OpenRouter
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "meta-llama/llama-3.2-90b-vision-instruct:free", // 100% Free Vision Model
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: prompt },
              ...imageContent,
            ],
          },
        ],
      }),
    });

    const data = await response.json();
    
    if (data.choices && data.choices.length > 0) {
      const text = data.choices[0].message.content;
      return NextResponse.json({ report: text });
    } else {
      console.error("OpenRouter Error:", data);
      return NextResponse.json({ error: "AI failed to generate a response" }, { status: 500 });
    }

  } catch (error) {
    console.error("AI Analysis Error:", error);
    return NextResponse.json({ error: "Failed to analyze product" }, { status: 500 });
  }
}