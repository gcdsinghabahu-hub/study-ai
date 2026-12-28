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
  const prompt = `You are a strict, highly accurate Sri Lankan academic examiner. Analyze the provided study material (book page images and/or text) and generate a verified study pack in ${lang}.
Read all Sinhala/English text, tables, and diagrams from the attached images carefully. Notice the "PDF PAGE X" label at the top of each page image.
Return ONLY valid JSON matching this exact structure:
{
  "title": "Short clear title in ${lang}",
  "summary": "A detailed, comprehensive summary in ${lang} (2 to 3 well-structured paragraphs covering all major concepts, facts, dates, and definitions strictly from the material)",
  "keyPoints": ["Detailed point 1", "Detailed point 2", "Detailed point 3", "Detailed point 4", "Detailed point 5", "Detailed point 6", "Detailed point 7", "Detailed point 8"],
  "quiz": [
    {
      "question": "Clear, unambiguous question text in ${lang}",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "answerIndex": 0,
      "page": "පිටුව X (or Page X)",
      "explanation": "Short, factually accurate explanation quoting the exact fact from that page in ${lang}"
    }
  ],
  "flashcards": [
    { "front": "Term or Question in ${lang}", "back": "Clear definition or answer in ${lang}" }
  ]
}
STRICT ZERO-ERROR RULES:
1. ZERO HALLUCINATION: Base EVERY question, option, and explanation 100% STRICTLY on facts visibly written in the provided images/text. NEVER invent names, dates, or words.
2. PAGE CITATION: For every quiz question, state the exact page number in "page" (use the textbook page number if visible, or the "PDF PAGE X" label).
3. VERIFY ANSWER INDEX: Double-check that "answerIndex" (0=A, 1=B, 2=C, 3=D) points to the EXACT correct option, and that ONLY ONE option is correct.
4. SKIP NON-STUDY PAGES: Ignore cover pages, copyright pages, or blank pages. If the selected pages have little study content, generate fewer questions rather than inventing facts.
5. SINHALA ACCURACY: If output is Sinhala (සිංහල), use exact Sri Lankan textbook Sinhala spelling and terminology as written in the book.
6. Generate up to 12 multiple-choice quiz questions and 4 flashcards per batch. IMPORTANT: Spread questions EVENLY across EVERY attached page (at least 2-3 questions from EACH page, never take all questions from only the first 1-2 pages). Keep explanations concise.${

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
      "gemini-3.8-flash",
      "gemini-3.5-flash-lite"
    ];

  let lastError = "Gemini API request failed";
  let lastStatus = 500;

  for (const model of models) {
    try {
      const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            contents: [{ parts }],
                   generationConfig: { responseMimeType: "application/json", temperature: 0.1 }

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
