import { container } from "@sapphire/framework";
import {
	DiscordAPIError,
	EmbedBuilder,
	type Message,
	type MessageReaction,
	type PartialMessageReaction,
	RESTJSONErrorCodes,
	StickerFormatType,
} from "discord.js";
import { and, eq } from "drizzle-orm";

import { getGuildSettings } from "~actions/guildSettings";

import db from "~database";
import {
	starboardBlacklist,
	starboardEmojis,
	starboardMessages,
} from "~database/schema";

const getStarboardEmoji = (guildId: string, emoji: string) => {
	return db.query.starboardEmojis.findFirst({
		where: { guildId, emoji },
	});
};

export const listStarboardEmojis = (guildId: string) => {
	return db.query.starboardEmojis.findMany({ where: { guildId } });
};

export const setStarboardEmoji = (
	guildId: string,
	emoji: string,
	threshold: number,
) => {
	return db
		.insert(starboardEmojis)
		.values({ guildId, emoji, threshold })
		.onConflictDoUpdate({
			target: [starboardEmojis.guildId, starboardEmojis.emoji],
			set: { threshold },
		});
};

export const removeStarboardEmoji = (guildId: string, emoji: string) => {
	return db
		.delete(starboardEmojis)
		.where(
			and(
				eq(starboardEmojis.guildId, guildId),
				eq(starboardEmojis.emoji, emoji),
			),
		)
		.returning();
};

export const listBlacklistedChannels = (guildId: string) => {
	return db.query.starboardBlacklist.findMany({ where: { guildId } });
};

export const blacklistChannel = (guildId: string, channelId: string) => {
	return db
		.insert(starboardBlacklist)
		.values({ guildId, channelId })
		.onConflictDoNothing()
		.returning();
};

export const unblacklistChannel = (guildId: string, channelId: string) => {
	return db
		.delete(starboardBlacklist)
		.where(
			and(
				eq(starboardBlacklist.guildId, guildId),
				eq(starboardBlacklist.channelId, channelId),
			),
		)
		.returning();
};

const isChannelBlacklisted = async (guildId: string, channelIds: string[]) => {
	const rows = await listBlacklistedChannels(guildId);
	return rows.some((row) => channelIds.includes(row.channelId));
};

const getStarboardMessage = (messageId: string, emoji: string) => {
	return db.query.starboardMessages.findFirst({
		where: { messageId, emoji },
	});
};

const addStarboardMessage = (
	messageId: string,
	emoji: string,
	starboardMessageId: string,
) => {
	return db
		.insert(starboardMessages)
		.values({ messageId, emoji, starboardMessageId });
};

const removeStarboardMessage = (messageId: string, emoji: string) => {
	return db
		.delete(starboardMessages)
		.where(
			and(
				eq(starboardMessages.messageId, messageId),
				eq(starboardMessages.emoji, emoji),
			),
		);
};

const queues = new Map<string, Promise<void>>();
export const queueStarboardUpdate = (
	reaction: MessageReaction | PartialMessageReaction,
) => {
	const key = reaction.message.id;
	const next = (queues.get(key) ?? Promise.resolve())
		.then(() => updateStarboard(reaction))
		.catch((error) => container.logger.error("starboard update failed", error));
	queues.set(key, next);
	next.finally(() => {
		if (queues.get(key) === next) queues.delete(key);
	});
};

const updateStarboard = async (
	reaction: MessageReaction | PartialMessageReaction,
) => {
	const { guild } = reaction.message;
	if (!guild) return;

	const settings = await getGuildSettings(guild.id);
	if (!settings?.starboardEnabled || !settings.starboardChannelId) return;
	if (reaction.message.channelId === settings.starboardChannelId) return;

	// threads inherit their parent channel's blacklist
	const { channel: source } = reaction.message;
	const sourceIds = [source.id];
	if (source.isThread() && source.parentId) sourceIds.push(source.parentId);
	if (await isChannelBlacklisted(guild.id, sourceIds)) return;

	const key = reaction.emoji.id ?? reaction.emoji.name;
	if (!key) return;
	const config = await getStarboardEmoji(guild.id, key);
	if (!config) return;

	const message = reaction.message.partial
		? await reaction.message.fetch()
		: reaction.message;
	const messageReaction = message.reactions.resolve(key);
	const totalCount = messageReaction?.count ?? 0;
	// the bot's own auto-reactions and reaction roles shouldn't count as votes
	const count = messageReaction?.me ? totalCount - 1 : totalCount;

	const channel = await guild.channels
		.fetch(settings.starboardChannelId)
		.catch(() => null);
	if (!channel?.isSendable() || !channel.isTextBased()) return;

	const post = {
		content: `${reaction.emoji} ${count} ${message.url}`,
		embeds: [buildEmbed(message)],
	};

	const aboveThreshold = count >= config.threshold;

	const existing = await getStarboardMessage(message.id, key);
	if (existing) {
		try {
			if (aboveThreshold) {
				await channel.messages.edit(existing.starboardMessageId, post);
				return;
			}
			await channel.messages.delete(existing.starboardMessageId);
		} catch (error) {
			if (
				!(
					error instanceof DiscordAPIError &&
					error.code === RESTJSONErrorCodes.UnknownMessage
				)
			)
				throw error;
		}
		await removeStarboardMessage(message.id, key);
	}

	if (!aboveThreshold) return;
	const sent = await channel.send(post);
	await addStarboardMessage(message.id, key, sent.id);
};

const buildEmbed = (message: Message) => {
	const image = message.attachments.find((attachment) =>
		attachment.contentType?.startsWith("image/"),
	);
	// "lottie" is apparently some sort of json-based animated sticker format and i am
	// way too lazy to figure out supporting it unless we really need to
	const sticker = message.stickers.find(
		(sticker) => sticker.format !== StickerFormatType.Lottie,
	);
	return new EmbedBuilder()
		.setAuthor({
			name: message.author.displayName,
			iconURL: message.author.displayAvatarURL(),
		})
		.setDescription(message.content || null)
		.setImage(image?.url ?? sticker?.url ?? null)
		.setTimestamp(message.createdAt);
};
