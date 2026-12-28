export default async function handler(req, res) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(500).json({ error: "GEMINI_API_KEY is not configured on Vercel." });
  }

  try {
    const { sourceText = "", images = [], language = "English" } = req.body || {};
    const hasText = typeof sourceText === "string" && sourceText.trim().length > 0;
    const hasImages = Array.isArray(images) && images.length > 0;

    if (!hasText && !hasImages) {
      return res.status(400).json({ error: "Please provide study text, a PDF, or page images." });
    }

    const lang = String(language || "English").trim();
    const pageCount = hasImages ? Math.min(images.length, 10) : 1;
    const targetMcqs = hasImages ? Math.min(pageCount * 3, 12) : 10;
    const targetPoints = hasImages ? Math.min(pageCount * 3, 12) : 8;

    const prompt = `You are an expert academic tutor and exam creator (like NotebookLM Study Guide). Analyze ALL attached book page photos and/or text carefully and generate a comprehensive, exam-ready study pack in ${lang}.

STRICT RULES:
1. COVER EVERY SINGLE PAGE: Read every attached page from first to last. Write NotebookLM-style structured short notes in "summary" using clear topic headings with '📌', bullet points with '•', and include ALL important dates, names, terms, causes, effects, and page numbers (e.g., පිටුව 80). Do NOT skip any page.
2. SPREAD MCQs EVENLY: Generate ${targetMcqs} multiple-choice questions spread evenly across EVERY attached page (about 3 questions per page). Never take all questions from only the first 1-2 pages.
3. PAGE NUMBER: Read the "PDF PAGE X" stamp at the top of each image (or textbook page number) and put it in the "page" field (e.g., "පිටුව 82"). For plain text without page numbers, use "Notes".
4. ZERO HALLUCINATION: Base EVERY note, question, option, and explanation 100% STRICTLY on the provided material. Never mix up historical names or invent outside facts. Verify that "answerIndex" (0=A, 1=B, 2=C, 3=D) matches the exact correct option.
5. SINHALA UNICODE ACCURACY: If output is Sinhala (සිංහල), use ONLY clean, standard Sinhala Unicode matching exact Sri Lankan textbook spellings. NEVER output Hebrew, Korean, or broken characters.
6. QUANTITY: Generate ${targetPoints} detailed short-note keyPoints, ${targetMcqs} multiple-choice quiz questions, and 3 flashcards.${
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
      "gemini-3.8-flash",
      "gemini-3.5-flash-lite",
      "gemini-2.5-flash-lite"
    ];

    const generationConfig = {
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
    };

    const startTime = Date.now();
    let lastError = "AI server is currently busy. Please try again in a few seconds.";
    let lastStatus = 503;

    for (const model of models) {
      const elapsed = Date.now() - startTime;
      const remaining = 52000 - elapsed;
      if (remaining < 8000) break;

      const perModelTimeout = Math.min(22000, remaining);

      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
          {
            method: "POST",
            signal: AbortSignal.timeout(perModelTimeout),
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              contents: [{ parts }],
              generationConfig
            })
          }
        );

        const rawText = await response.text();
        let data;
        try {
          data = JSON.parse(rawText);
        } catch {
          lastError = `Invalid response from ${model}`;
          lastStatus = 502;
          continue;
        }

        if (!response.ok) {
          lastError = data?.error?.message || `Model ${model} failed`;
          lastStatus = response.status;
          continue;
        }

        const candidateText = data?.candidates?.[0]?.content?.parts?.[0]?.text;
        if (!candidateText) {
          lastError = `Empty response from ${model}`;
          lastStatus = 502;
          continue;
        }

        const cleanJson = candidateText
          .replace(/^```json\s*/i, "")
          .replace(/^```\s*/i, "")
          .replace(/\s*```$/i, "")
          .trim();

        const parsed = JSON.parse(cleanJson);
        return res.status(200).json(parsed);
      } catch (err) {
        lastError = err?.name === "TimeoutError"
          ? "High demand timeout, switching backup model..."
          : (err?.message || "Connection error");
        lastStatus = 503;
        continue;
      }
    }

    return res.status(lastStatus).json({ error: lastError });
  } catch (err) {
    return res.status(500).json({ error: err?.message || "Internal server error" });
  }
}
