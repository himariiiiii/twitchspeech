// Vercel serverless function: browser audio -> OpenAI transcription.
// Set OPENAI_API_KEY in the Vercel project's Environment Variables.
export default async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed.' });
  }

  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'Speech transcription is not configured.' });
  }

  try {
    const body = req.body || {};
    if (typeof body.audio !== 'string' || !body.audio) {
      return res.status(400).json({ error: 'No audio data was received.' });
    }
    // Keep requests small and predictable; the client sends a fresh ~5 second clip.
    if (body.audio.length > 5_000_000) {
      return res.status(413).json({ error: 'Audio segment is too large. Try again.' });
    }

    const audioBuffer = Buffer.from(body.audio, 'base64');
    if (!audioBuffer.length) {
      return res.status(400).json({ error: 'The audio segment was empty.' });
    }

    const mimeType = typeof body.mimeType === 'string' && /^audio\/[a-z0-9.+-]+$/i.test(body.mimeType)
      ? body.mimeType
      : 'audio/webm';
    const languageMap = {
      'en-US':'en', 'en-GB':'en', 'ja-JP':'ja', 'es-ES':'es',
      'ko-KR':'ko', 'fr-FR':'fr', 'de-DE':'de'
    };
    const language = languageMap[body.language] || 'en';

    const form = new FormData();
    form.append('file', new Blob([audioBuffer], { type: mimeType }), mimeType.includes('mp4') ? 'speech.mp4' : 'speech.webm');
    form.append('model', 'gpt-4o-mini-transcribe');
    form.append('language', language);
    form.append('response_format', 'json');

    const upstream = await fetch('https://api.openai.com/v1/audio/transcriptions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + apiKey },
      body: form
    });
    const result = await upstream.json().catch(() => ({}));
    if (!upstream.ok) {
      console.error('OpenAI transcription error:', upstream.status, result);
      return res.status(502).json({
        error: result.error?.message || 'The transcription provider rejected the audio.'
      });
    }

    return res.status(200).json({ text: result.text || '' });
  } catch (error) {
    console.error('Transcription request failed:', error);
    return res.status(500).json({ error: 'The transcription server encountered an error.' });
  }
}
