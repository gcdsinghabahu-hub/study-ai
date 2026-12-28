module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Server API key is not configured in Vercel." });
  }

  const { sourceText, images, language } = req.body || {};
  const hasText = sourceText && String(sourceText).trim().length > 0;
  const hasImages = Array.isArray(images) && images.length > 0;

  if (!hasText && !hasImages) {
    return res.status(400).json({ error: "No study material or book photos provided." });
  }

  const lang = language || "English";
  const prompt = `You are an expert academic tutor and exam creator (like NotebookLM Study Guide). Analyze ALL attached book page photos/text carefully and generate a comprehensive, exam-ready study pack in ${lang}.
Return ONLY valid JSON matching this exact structure:
{
  "title": "Clear chapter/lesson title in ${lang}",
  "summary": "NotebookLM-style structured short notes covering EVERY page provided. Use clear topic headings with '📌', bullet points with '•', and include ALL important dates, names, terms, causes, effects, and page numbers (e.g., පිටුව 80). Do NOT skip any page.",
  "keyPoints": [
    "📌 [Topic / පිටුව X]: Crisp exam-ready short note with exact names/dates",
    "📌 [Topic / පිටුව Y]: Crisp exam-ready short note with exact names/dates"
  ],
  "quiz": [
    {
      "question": "Clear, unambiguous exam-style question in ${lang}",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "answerIndex": 0,
      "explanation": "1-sentence factual explanation in ${lang}",
      "page": "පිටුව X"
    }
  ],
  "flashcards": [
    { "front": "Key Term or Date in ${lang}", "back": "Exact short definition/fact in ${lang}" }
  ]
}
STRICT RULES:
1. COVER EVERY SINGLE PAGE: You MUST read every attached page from first to last. Write short notes and keyPoints covering ALL pages, and create 3 MCQs from EACH page (e.g., 4 pages = 12 MCQs). Never stop after the first 1-2 pages.
2. PAGE NUMBER: Read the "PDF PAGE X" stamp at the top of each image and put the exact page (e.g., "පිටුව 82") in the "page" field.
3. ZERO HALLUCINATION: Base EVERY note, question, and option STRICTLY on the provided pages. Never mix up historical names or invent outside facts.
4. SINHALA UNICODE ACCURACY: If output is Sinhala (සිංහල), use ONLY clean, standard Sinhala Unicode. NEVER output Hebrew, Korean, or broken characters. Copy exact textbook spellings.
5. QUANTITY PER BATCH: Generate 6 detailed keyPoints (structured short notes), 6 multiple-choice questions (3 from EACH page), and 2 flashcards.${
    hasText ? `\n\nStudy Material:\n${String(sourceText).slice(0, 12000)}` : ""
  }`;


  const parts = [{ text: prompt }];

  if (hasImages) {
    const safeImages = images.slice(0, 10);
    for (const img of safeImages) {
      if (img && img.data && img.mimeType) {
        parts.push({
          inlineData: {
            mimeType: img.mimeType,
            data: img.data
          }
        });
      }
    }
     }
  

      const models = [
   "gemini-2.5-flash",
   "gemini-2.5-flash-lite",
   "gemini-2.0-flash"
 ];

  let lastError = "Gemini API request failed";
  let lastStatus = 500;

  for (const model of models) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: "POST",
               method: "POST",
     signal: AbortSignal.timeout(18000),
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts }],
                            generationConfig: {
            responseMimeType: "application/json",
            temperature: 0.1,
            maxOutputTokens: 8192,
            responseSchema: {
              type: "OBJECT",
              properties: {
                title: { type: "STRING" },
                summary: { type: "STRING" },
                keyPoints: { type: "ARRAY", items: { type: "STRING" } },
                quiz: {
                  type: "ARRAY",
                  items: {
                    type: "OBJECT",
                    properties: {
                      question: { type: "STRING" },
                      options: { type: "ARRAY", items: { type: "STRING" } },
                      answerIndex: { type: "INTEGER" },
                      explanation: { type: "STRING" },
                      page: { type: "STRING" }
                    },
                    required: ["question", "options", "answerIndex", "explanation", "page"]
                  }
                },
                flashcards: {
                  type: "ARRAY",
                  items: {
                    type: "OBJECT",
                    properties: {
                      front: { type: "STRING" },
                      back: { type: "STRING" }
                    },
                    required: ["front", "back"]
                  }
                }
              },
              required: ["title", "summary", "keyPoints", "quiz", "flashcards"]
            }
          }


          })
        }
      );

      const data = await response.json();

      if (!response.ok) {
        lastError = data.error?.message || "Gemini API request failed";
        lastStatus = response.status;
        // High demand, rate limit, or model unavailable -> try next backup model
        if (response.status === 429 || response.status === 503 || response.status === 404) {
          continue;
        }
        return res.status(response.status).json({ error: lastError });
      }

      const rawJson = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (!rawJson) {
        lastError = "Empty response from AI model";
        continue;
      }

      const cleanedJson = rawJson.replace(/^```json\s*/i, "").replace(/```$/i, "").trim();
      const studyData = JSON.parse(cleanedJson);
      return res.status(200).json(studyData);
    } catch (err) {
      lastError = err.message || "Internal server error";
    }
  }

  return res.status(lastStatus).json({ error: lastError });
};
