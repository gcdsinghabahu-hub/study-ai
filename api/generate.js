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
  const prompt = `You are an expert study assistant. Analyze the provided study material (text and/or book page photos) and generate a complete study pack in ${lang}.
Read all text, diagrams, and notes from any attached photos carefully.
Return ONLY valid JSON matching this exact structure:
{
  "title": "Short clear title in ${lang}",
  "summary": "A clear 3-4 sentence summary in ${lang}",
  "keyPoints": ["Point 1", "Point 2", "Point 3", "Point 4", "Point 5"],
  "quiz": [
    {
      "question": "Question text in ${lang}",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "answerIndex": 0,
      "explanation": "Short explanation in ${lang}"
    }
  ],
  "flashcards": [
    { "front": "Term or Question in ${lang}", "back": "Definition or Answer in ${lang}" }
  ]
}
Generate up to 25 multiple-choice quiz questions (aim for 25 if the content allows, each with 4 options) and 25 flashcards. Keep explanations concise.${

    hasText ? `\n\nStudy Material:\n${String(sourceText).slice(0, 25000)}` : ""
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
    "gemini-3.5-flash-lite",
    "gemini-3.8-flash"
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
            generationConfig: { responseMimeType: "application/json" }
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
