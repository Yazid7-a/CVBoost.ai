export const config = { runtime: 'edge' };

const ALLOWED_ORIGIN = '*'; // En producción: tu dominio exacto

export default async function handler(req) {
  // Solo POST
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Método no permitido' }), {
      status: 405,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  // Leer y validar body
  let body;
  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: 'Body inválido' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  const { cvText, jobDescription } = body;

  if (!cvText || !jobDescription) {
    return new Response(JSON.stringify({ error: 'Faltan campos obligatorios' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  // Límites de tamaño (protección contra abuso)
  if (cvText.length > 8000 || jobDescription.length > 3000) {
    return new Response(JSON.stringify({ error: 'Texto demasiado largo' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  // La API key NUNCA sale del servidor
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) {
    return new Response(JSON.stringify({ error: 'Configuración del servidor incorrecta' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }

  // Llamada a Claude
  try {
    const claudeResponse = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01'
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 1500,
        system: `Eres un experto en RRHH y sistemas ATS especializado en el mercado laboral español. 
Analiza CVs y ofertas de trabajo y devuelve SIEMPRE un JSON válido y nada más. 
Sin explicaciones, sin markdown, solo el objeto JSON.`,
        messages: [{
          role: 'user',
          content: `Analiza este CV contra esta oferta de trabajo.

CV del candidato:
${cvText.substring(0, 3000)}

Oferta de trabajo:
${jobDescription.substring(0, 2000)}

Devuelve exactamente este JSON (sin texto adicional):
{
  "ats_score": 65,
  "score_explanation": "Explicación del score",
  "missing_keywords": [
    {"keyword": "React", "importance": "alta", "context": "Requerido en la oferta"}
  ],
  "critical_issues": [
    {"issue": "No incluye logros cuantificados", "severity": "alta"}
  ],
  "quick_wins": [
    "Añade las keywords principales en tu sección de habilidades"
  ],
  "full_report": {
    "rewritten_bullets": ["Bullet 1 formato STAR", "Bullet 2", "Bullet 3", "Bullet 4", "Bullet 5"],
    "professional_summary": "Resumen profesional personalizado",
    "cover_letter": "Carta de presentación completa",
    "linkedin_improvements": ["Mejora 1", "Mejora 2", "Mejora 3", "Mejora 4", "Mejora 5"]
  }
}`
        }]
      })
    });

    if (!claudeResponse.ok) {
      const err = await claudeResponse.json();
      throw new Error(err.error?.message || 'Error de Claude API');
    }

    const data = await claudeResponse.json();
    const text = data.content[0].text;
    const cleaned = text.replace(/```json|```/g, '').trim();
    const result = JSON.parse(cleaned);

    return new Response(JSON.stringify(result), {
      status: 200,
      headers: {
        'Content-Type': 'application/json',
        'Access-Control-Allow-Origin': ALLOWED_ORIGIN
      }
    });

  } catch (err) {
    return new Response(JSON.stringify({
      error: 'Error al analizar el CV. Inténtalo de nuevo.',
      detail: err.message
    }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' }
    });
  }
}
