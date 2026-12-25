'use strict';

/** Strip line breaks and Markdown table separators from a single-line field. */
function oneLine(text) {
  return String(text ?? '').replace(/[\r\n]+/g, ' ').replace(/\|/g, '/').trim();
}

/** Pick the first sentence and retain whole CJK words where possible. */
function smartHook(text, max = 150) {
  const input = oneLine(text);
  if (input.length <= max) return input;
  const first = input.split(/(?<=[。！？；.!?;])/)[0].trim();
  if (first.length <= max) return first;
  const head = input.slice(0, Math.max(1, max - 1));
  return head.slice(0, Math.max(0, head.length - 1)) + '…';
}

module.exports = { oneLine, smartHook };
