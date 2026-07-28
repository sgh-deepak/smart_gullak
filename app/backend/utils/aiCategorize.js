const Anthropic = require('@anthropic-ai/sdk');

const anthropic = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });
// Haiku - fast and cheap, which matters here since categorization runs on
// every transaction and shouldn't meaningfully slow down "add transaction."
const MODEL = 'claude-haiku-4-5-20251001';

// items: [{ note, type }]: categories: [{ id, name, type }]
// Returns an array of category_id (or null) parallel to `items`, in the same
// order. Never throws - any failure (bad API key, network error, malformed
// response) falls back to an all-null array, so a broken AI call can never
// block a user from saving a transaction.
async function suggestCategoriesBatch(items, categories) {
  if (items.length === 0) return [];
  if (categories.length === 0) return items.map(() => null);

  const categoryList = categories.map((c) => `${c.id}: ${c.name} (${c.type})`).join('\n');
  const itemList = items
    .map((it, i) => `${i}. [${it.type}] "${it.note || '(no note)'}"`)
    .join('\n');

  try {
    const response = await anthropic.messages.create({
      model: MODEL,
      max_tokens: 1024,
      // "tools" forces a structured JSON response instead of free-form text -
      // far more reliable to parse than asking the model to "reply in JSON"
      // and hoping it doesn't add extra commentary around it.
      tools: [
        {
          name: 'categorize_transactions',
          description:
            'Assigns the best-matching category ID to each transaction, or null if none fit well.',
          input_schema: {
            type: 'object',
            properties: {
              assignments: {
                type: 'array',
                items: { type: ['integer', 'null'] },
                description: 'Category ID (or null) for each transaction, in the same order given.',
              },
            },
            required: ['assignments'],
          },
        },
      ],
      tool_choice: { type: 'tool', name: 'categorize_transactions' },
      messages: [
        {
          role: 'user',
          content: `Available categories (id: name (type)):\n${categoryList}\n\nTransactions to categorize (index. [type] "note"):\n${itemList}\n\nFor each transaction, pick the single best-matching category id from the list above that has the SAME type (income/expense) as the transaction. Bank transaction notes are often messy (UPI references, merchant codes) - use your judgement to spot merchant names (e.g. "Swiggy", "MAKEMYTRIP", "Zepto") even inside noisy text. If nothing fits reasonably, use null. Only use category ids listed above.`,
        },
      ],
    });

    const toolUse = response.content.find((block) => block.type === 'tool_use');
    const assignments = toolUse?.input?.assignments;
    if (!Array.isArray(assignments) || assignments.length !== items.length) {
      return items.map(() => null);
    }

    // Guard against the model inventing an id that was never in our list
    const validIds = new Set(categories.map((c) => c.id));
    return assignments.map((id) => (validIds.has(id) ? id : null));
  } catch (err) {
    console.error('AI categorization failed:', err.message);
    return items.map(() => null);
  }
}

async function suggestCategory(note, type, categories) {
  const [result] = await suggestCategoriesBatch([{ note, type }], categories);
  return result;
}

module.exports = { suggestCategoriesBatch, suggestCategory };
