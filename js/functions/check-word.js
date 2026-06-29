// Official Macedonian language corpus search URL.
// Append an encoded word to query it.
const MACEDONIAN_DICTIONARY_BASE_URL = 'https://makedonski.gov.mk/corpus/s?q=';

// Mistral model to use. "mistral-small-latest" is fast and cheap for short tasks.
const MISTRAL_MODEL_NAME = 'mistral-small-latest';

// Mistral API endpoint for chat completions.
const MISTRAL_API_URL = 'https://api.mistral.ai/v1/chat/completions';

// Maximum number of tokens Mistral should return.
// 200 is more than enough for a short JSON response like {"approved":true,"reason":""}.
const MISTRAL_MAX_RESPONSE_TOKENS = 200;

// How deterministic Mistral's response should be.
// 0.1 = very consistent (almost always gives the same answer for the same input).
const MISTRAL_TEMPERATURE = 0.1;

// CORS headers added to every response so the browser can read the reply
// even though it comes from a different domain (the Netlify function URL).
const CORS_HEADERS = {
  'Access-Control-Allow-Origin':  '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};


// =============================================================================
// STEP 1 — DICTIONARY CHECK
// =============================================================================

/**
 * Looks up the word in the official Macedonian language corpus
 * at makedonski.gov.mk to determine whether it already exists.
 *
 * Returns:
 *   true   – the word exists in the dictionary (submission should be rejected)
 *   false  – the word does not exist (good — we want new words)
 *   null   – the lookup failed (network error, site down, etc.)
 *            Callers should treat null as "unknown" and NOT block the submission.
 *
 * @param {string} wordToLookUp – the word exactly as the user typed it
 * @returns {Promise<boolean|null>}
 */
async function checkIfWordExistsInOfficialDictionary(wordToLookUp) {
  const dictionarySearchUrl =
    MACEDONIAN_DICTIONARY_BASE_URL + encodeURIComponent(wordToLookUp);

  try {
    const dictionaryResponse = await fetch(dictionarySearchUrl, {
      headers: {
        // Identify our bot so the server can see it is a legitimate automated request.
        'User-Agent': 'Mozilla/5.0 (compatible; ZborotvorbaBot/1.0)',
      },
    });

    // If the dictionary site returned an error, treat it as "unknown" so we do
    // not unfairly block submissions just because the site is temporarily down.
    if (!dictionaryResponse.ok) return null;

    const dictionaryPageHtml = await dictionaryResponse.text();

    // The dictionary page includes this Macedonian phrase when nothing was found.
    if (dictionaryPageHtml.includes('Нема зборови')) return false;

    // Check for an exact whole-word match so that, for example, searching for
    // "кон" does not falsely match inside "коњ" or "конечно".
    // We use a Cyrillic-aware word boundary: a character that is NOT a Cyrillic
    // letter on either side of the word.
    const escapedWord = wordToLookUp.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const exactWordBoundaryPattern = new RegExp(
      `(?<![\\u0400-\\u04FF])${escapedWord}(?![\\u0400-\\u04FF])`,
      'iu'
    );

    return exactWordBoundaryPattern.test(dictionaryPageHtml);

  } catch (networkOrParseError) {
    console.error('Dictionary lookup failed with error:', networkOrParseError);
    return null; // Unknown — do not block the submission.
  }
}


// =============================================================================
// STEP 2 — AI CHECK (MISTRAL)
// =============================================================================

/**
 * Builds the prompt that is sent to Mistral.
 *
 * The prompt is in Macedonian because Mistral performs better when the language
 * of the prompt matches the language of the content being evaluated.
 *
 * Important: the prompt explicitly tells Mistral NOT to check whether the word
 * exists — that was already done by the dictionary check in Step 1.
 *
 * @param {string} word       – the invented word
 * @param {string} definition – the user's definition of the word
 * @returns {string} the full prompt string
 */
function buildMistralValidationPrompt(word, definition) {
  return `Ти си валидатор за натпреварот „Зборотворба" — натпревар за НОВОИЗМИСЛЕНИ македонски зборови.

ЗБОР: „${word}"
ДЕФИНИЦИЈА: „${definition}"

ВАЖНО: НЕ проверувај дали зборот веќе постои — за тоа е користен официјалниот речник. Зборот ВЕЌЕ Е ПОТВРДЕН како нов.

Твоја задача: одобри или одбиј врз основа САМО на следните критериуми.

ОДБИЈ ако:
1. Зборот е random низа букви без препознатлива структура (пр. „АСДАСД", „ЕЊФОИСДНКЛ").
2. Дефиницијата е бесмислена, не на македонски, или нема врска со зборот.
3. Зборот или дефиницијата содржат вулгарност, пцовки или навреди.
4.Зборот има вид на вулгарност или пцовка, дури и ако не е директно вулгарен (пр. „пич", „кур", „гз").

ОДОБРИ ако:
✓ Зборот личи на можен македонски збор (има вокали, изговорлив е).
✓ Дефиницијата е смислена реченица на македонски.
✓ Нема вулгарност.
✓ Дефиницијата има врска со зборот (не е тотално случајна).

Биди ВЕЛИКОДУШЕН — креативни нови зборови треба да бидат одобрени, дури и ако звучат необично.

Одговори САМО со валиден JSON:
{"approved": true, "reason": ""}
или
{"approved": false, "reason": "кратка причина на македонски, max 12 збора"}`;
}

/**
 * Sends the word and definition to Mistral for AI validation.
 *
 * Returns a parsed object like:
 *   { approved: true,  reason: "" }
 *   { approved: false, reason: "Зборот е случајна низа букви." }
 *
 * On any Mistral error, returns { approved: false, reason: <error description> }
 * so the caller always gets a consistent shape back.
 *
 * @param {string} wordToValidate       – the invented word
 * @param {string} definitionToValidate – the user's definition
 * @returns {Promise<{ approved: boolean, reason: string }>}
 */
async function validateWordWithMistralAI(wordToValidate, definitionToValidate) {
  const mistralApiKey = process.env.MISTRAL_API_KEY;

  // Catch missing API key early — avoids a pointless network round-trip and
  // prevents the raw "401 Unauthorized" from leaking to the client.
  if (!mistralApiKey) {
    console.error('MISTRAL_API_KEY environment variable is not set.');
    return { approved: false, reason: 'AI проверката не е достапна.' };
  }

  const validationPrompt = buildMistralValidationPrompt(wordToValidate, definitionToValidate);

  const mistralResponse = await fetch(MISTRAL_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type':  'application/json',
      'Authorization': `Bearer ${mistralApiKey}`,
    },
    body: JSON.stringify({
      model:           MISTRAL_MODEL_NAME,
      temperature:     MISTRAL_TEMPERATURE,
      max_tokens:      MISTRAL_MAX_RESPONSE_TOKENS,
      // Ask Mistral to return a JSON object, not free-form text.
      response_format: { type: 'json_object' },
      messages: [
        { role: 'user', content: validationPrompt },
      ],
    }),
  });

  if (!mistralResponse.ok) {
    const mistralErrorText = await mistralResponse.text();
    console.error('Mistral API returned an error:', mistralResponse.status, mistralErrorText);
    // Return a friendly message — never leak the raw API error to the client.
    return { approved: false, reason: 'AI проверката не е достапна. Обиди се повторно.' };
  }

  const mistralResponseData = await mistralResponse.json();

  // Extract the raw text content from Mistral's response structure.
  const rawResponseText = mistralResponseData.choices?.[0]?.message?.content || '';

  // Strip any accidental markdown code fences (e.g. ```json ... ```) before parsing.
  const cleanedJsonText = rawResponseText.replace(/```json|```/gi, '').trim();

  try {
    return JSON.parse(cleanedJsonText);
  } catch (jsonParseError) {
    console.error('Failed to parse Mistral JSON response:', jsonParseError, 'Raw text:', rawResponseText);
    return { approved: false, reason: 'AI проверката не е достапна. Обиди се повторно.' };
  }
}


// =============================================================================
// RESPONSE HELPERS
// =============================================================================

/**
 * Builds a standard successful HTTP 200 response with JSON body and CORS headers.
 *
 * @param {object} responseBody – the object to send as JSON
 * @returns {object} Netlify response object
 */
function buildJsonResponse(responseBody) {
  return {
    statusCode: 200,
    headers: {
      ...CORS_HEADERS,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(responseBody),
  };
}

/**
 * Builds a rejection response (HTTP 200 but approved: false).
 * Used when we know the word should be rejected without needing the AI.
 *
 * @param {string} rejectionReason – human-readable reason in Macedonian
 * @returns {object} Netlify response object
 */
function buildRejectionResponse(rejectionReason) {
  return buildJsonResponse({ approved: false, reason: rejectionReason });
}


// =============================================================================
// MAIN HANDLER
// =============================================================================

/**
 * Netlify serverless function entry point.
 * Called automatically by Netlify when a request hits this function's URL.
 *
 * Handles:
 *   OPTIONS – preflight CORS request (browser sends this before the real POST)
 *   POST    – the actual validation request
 *   Other   – rejected with 405 Method Not Allowed
 */
exports.handler = async (event) => {

  // ── Handle CORS preflight ──
  // Browsers send an OPTIONS request first to check whether the server allows
  // cross-origin requests. We respond immediately with the CORS headers.
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: CORS_HEADERS, body: '' };
  }

  // ── Reject non-POST requests ──
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: CORS_HEADERS, body: 'Method Not Allowed' };
  }

  try {
    // ── Parse the request body ──
    const { word: submittedWord, definition: submittedDefinition } = JSON.parse(event.body);

    if (!submittedWord || !submittedDefinition) {
      return buildRejectionResponse('Недостасува збор или дефиниција.');
    }

    // ── Step 1: Dictionary check ──
    // If the word already exists in the official dictionary, reject it immediately.
    // If the lookup fails (null), we skip this step and let the AI decide.
    const wordAlreadyExistsInDictionary = await checkIfWordExistsInOfficialDictionary(submittedWord);

    if (wordAlreadyExistsInDictionary === true) {
      return buildRejectionResponse(
        `Зборот „${submittedWord}" веќе постои во македонскиот јазик.`
      );
    }

    // ── Step 2: AI check ──
    // Validate structure, definition quality, and vulgarity via Mistral.
    const aiValidationResult = await validateWordWithMistralAI(submittedWord, submittedDefinition);

    // Return Mistral's JSON response directly — it already has the right shape.
    // We build a fresh response object instead of forwarding the raw fetch response.
    return buildJsonResponse(aiValidationResult);

  } catch (unexpectedError) {
    console.error('check-word handler encountered an unexpected error:', unexpectedError);
    return buildRejectionResponse('AI проверката не успеа.');
  }
};
