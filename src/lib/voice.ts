// SpeechRecognition returns the full result list on each event, including
// earlier final phrases. Rebuild it instead of appending duplicate fragments.
export function combineSpeech(prefix: string, results: ArrayLike<{0?:{transcript?:string}}>) {
  return [prefix, ...Array.from(results, r => r[0]?.transcript ?? "")]
    .map(s => s.trim()).filter(Boolean).join(" ");
}

export function rankVoices(voices: SpeechSynthesisVoice[], locale: string) {
  const lang = locale.slice(0,2);
  const score = (v: SpeechSynthesisVoice) =>
    (v.lang.replace("_","-").toLowerCase() === locale.toLowerCase() ? 10 : 0) +
    (/natural|neural|premium|enhanced/i.test(v.name) ? 6 : /google|online/i.test(v.name) ? 3 : 0) +
    (v.default ? 1 : 0);
  return voices.filter(v => v.lang.toLowerCase().startsWith(lang))
    .sort((a,b) => score(b) - score(a));
}

export function speechText(input: string) {
  return input.replace(/https?:\/\/\S+/gi, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\bETA\b/g,"estimated delivery time")
    .replace(/\bGST\b/g,"G S T")
    .replace(/\b(\d+)\s*×/g,"$1 portions of ")
    .replace(/\b(\d+)\s*\/\s*5\b/g,"$1 out of 5")
    .replace(/\b(\d+)\s*mins?\b/gi,"$1 minutes")
    .replace(/\b(\d+)\s*kcal\b/gi,"$1 calories")
    .replace(/\b(\d+)\s*g\b/g,"$1 grams")
    .replace(/\b(incl|est)\./gi, m => m.toLowerCase() === "incl." ? "including" : "estimated")
    .replace(/[*_`#>~|]/g,"").replace(/\s+([.!?,])/g,"$1");
}
