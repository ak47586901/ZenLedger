import { GoogleGenAI, Type } from "@google/genai";

const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY || "" });

export async function getFinancialInsights(transactions: any[], currency: string) {
  if (!transactions.length) return "Add some transactions to get AI insights!";

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Analyze these financial transactions and provide 3-4 concise, actionable insights or observations. 
      Format as Markdown. Currency is ${currency}.
      Transactions: ${JSON.stringify(transactions.slice(0, 50))}`,
      config: {
        systemInstruction: "You are a professional financial advisor. Be concise, encouraging, and data-driven.",
      }
    });

    return response.text || "No insights available at the moment.";
  } catch (error) {
    console.error("Gemini Error:", error);
    return "Failed to fetch AI insights. Please check your API key.";
  }
}

export async function suggestCategory(note: string) {
  try {
    const response = await ai.models.generateContent({
      model: "gemini-3-flash-preview",
      contents: `Suggest a single category name for this transaction note: "${note}". Return only the category name.`,
      config: {
        responseMimeType: "text/plain",
      }
    });
    return response.text?.trim() || "General";
  } catch (error) {
    return "General";
  }
}
