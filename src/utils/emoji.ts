import { container } from "@sapphire/framework";
import { parseEmoji } from "discord.js";

// custom emojis are stored by id, unicode ones by the emoji itself
export const toEmojiKey = (input: string) => {
	const trimmed = input.trim();
	if (/^<a?:\w+:\d+>$/.test(trimmed)) return parseEmoji(trimmed)?.id ?? null;
	return /^(?:\p{RGI_Emoji}|\p{Regional_Indicator})$/v.test(trimmed)
		? trimmed
		: null;
};

export const formatEmojiKey = (key: string) => {
	return /^\d+$/.test(key)
		? (container.client.emojis.cache.get(key)?.toString() ?? `<:_:${key}>`)
		: key;
};
