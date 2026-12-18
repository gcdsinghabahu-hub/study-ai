module.exports = async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "Server API key is not configured in Vercel." });
  }

  const { sourceText, language } = req.body || {};
  if (!sourceText) {
    return res.status(400).json({ error: "No study material provided." });
  }

  const lang = language || "English";
  const prompt = `You are an expert study assistant. Analyze the following study material and generate a complete study pack in ${lang}.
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
Create 5 MCQ quiz questions and 6 flashcards.

Study Material:
${String(sourceText).slice(0, 25000)}`;

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash-lite:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json" }
        })
      }
    );

    const data = await response.json();
    if (!response.ok) {
      return res.status(response.status).json({
        error: data.error?.message || "Gemini API request failed"
      });
    }

    const rawJson = data.candidates?.[0]?.content?.parts?.[0]?.text;
    const studyData = JSON.parse(rawJson);
    return res.status(200).json(studyData);
  } catch (err) {
    return res.status(500).json({ error: err.message || "Internal server error" });
  }
};
