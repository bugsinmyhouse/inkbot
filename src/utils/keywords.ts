export const MAX_KEYWORD_LENGTH = 50;

const LINK = /https?:\/\/\S+/gi;
const CUSTOM_EMOJI = /<a?:\w+:\d+>/g;

export const normalizeText = (input: string) => {
	return input
		.replace(LINK, " ")
		.replace(CUSTOM_EMOJI, " ")
		.replace(/[‘’]/g, "'")
		.replace(/[“”]/g, '"')
		.replace(/\s+/g, " ")
		.trim()
		.toLowerCase();
};

// \b only understands ascii letters and breaks on keywords like ":3".
// underscores are skipped over so "_dog_" matches but "dog_house" doesn't
const containsKeyword = (text: string, keyword: string) => {
	const pattern = new RegExp(
		`(?<![\\p{L}\\p{N}]_*)${RegExp.escape(keyword)}(?!_*[\\p{L}\\p{N}])`,
		"u",
	);
	return pattern.test(text);
};

export const findKeywordMatches = <Entry extends { keyword: string }>(
	content: string,
	entries: Entry[],
) => {
	const text = normalizeText(content);
	return entries.filter(({ keyword }) => containsKeyword(text, keyword));
};
