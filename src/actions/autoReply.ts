import { container } from "@sapphire/framework";
import type { Message } from "discord.js";
import { and, asc, eq, sql } from "drizzle-orm";

import db from "~database";
import {
	autoReactions,
	autoReplies,
	autoReplyBlacklist,
	autoReplyRoleLimits,
} from "~database/schema";
import { downloadImage, extractImageLinks } from "~utils/imageLinks";
import { findKeywordMatches } from "~utils/keywords";

export type RoleLimits = {
	whitelistRoleIds: string[];
	blacklistRoleIds: string[];
};

export const listAutoReplies = (guildId: string) => {
	return db.query.autoReplies.findMany({
		where: { guildId },
		orderBy: { keyword: "asc" },
	});
};

export const setAutoReply = (
	guildId: string,
	keyword: string,
	reply: string,
	cooldown: number,
	chance: number,
) => {
	return db
		.insert(autoReplies)
		.values({ guildId, keyword, reply, cooldown, chance })
		.onConflictDoUpdate({
			target: [autoReplies.guildId, autoReplies.keyword],
			set: { reply, cooldown, chance },
		});
};

export const triggerAutoReply = (guildId: string, keyword: string) => {
	return db
		.update(autoReplies)
		.set({ latest: new Date() })
		.where(
			and(eq(autoReplies.guildId, guildId), eq(autoReplies.keyword, keyword)),
		)
		.returning()
		.all();
};

export const removeAutoReply = async (guildId: string, keyword: string) => {
	const removed = await db
		.delete(autoReplies)
		.where(
			and(eq(autoReplies.guildId, guildId), eq(autoReplies.keyword, keyword)),
		)
		.returning();

	await clearUnusedRoleLimits(guildId, keyword);

	return removed;
};

export const listAutoReactions = (guildId: string) => {
	return db.query.autoReactions.findMany({
		where: { guildId },
		orderBy: (table) => [asc(table.keyword), sql`rowid`],
	});
};

export const addAutoReaction = (
	guildId: string,
	keyword: string,
	emoji: string,
	cooldown: number,
	chance: number,
) => {
	return db
		.insert(autoReactions)
		.values({ guildId, keyword, emoji, cooldown, chance })
		.onConflictDoNothing()
		.returning();
};

export const triggerAutoReaction = (
	guildId: string,
	keyword: string,
	emoji: string,
) => {
	return db
		.update(autoReactions)
		.set({ latest: new Date() })
		.where(
			and(
				eq(autoReactions.guildId, guildId),
				eq(autoReactions.keyword, keyword),
				eq(autoReactions.emoji, emoji),
			),
		)
		.returning()
		.all();
};

// removes all of the keyword's reactions if there's no emoji
export const removeAutoReactions = async (
	guildId: string,
	keyword: string,
	emoji?: string,
) => {
	const removed = await db
		.delete(autoReactions)
		.where(
			and(
				eq(autoReactions.guildId, guildId),
				eq(autoReactions.keyword, keyword),
				emoji ? eq(autoReactions.emoji, emoji) : undefined,
			),
		)
		.returning();

	await clearUnusedRoleLimits(guildId, keyword);

	return removed;
};

export const isKeywordInUse = async (guildId: string, keyword: string) => {
	const reply = await db.query.autoReplies.findFirst({
		where: { guildId, keyword },
	});
	if (reply) return true;

	const reaction = await db.query.autoReactions.findFirst({
		where: { guildId, keyword },
	});
	return Boolean(reaction);
};

export const getRoleLimitsByKeyword = async (guildId: string) => {
	const rows = await db.query.autoReplyRoleLimits.findMany({
		where: { guildId },
	});

	return new Map<string, RoleLimits>(rows.map((row) => [row.keyword, row]));
};

export const setRoleLimits = (
	guildId: string,
	keyword: string,
	roleLimits: RoleLimits,
) => {
	return db
		.insert(autoReplyRoleLimits)
		.values({ guildId, keyword, ...roleLimits })
		.onConflictDoUpdate({
			target: [autoReplyRoleLimits.guildId, autoReplyRoleLimits.keyword],
			set: roleLimits,
		});
};

export const clearRoleLimits = (guildId: string, keyword: string) => {
	return db
		.delete(autoReplyRoleLimits)
		.where(
			and(
				eq(autoReplyRoleLimits.guildId, guildId),
				eq(autoReplyRoleLimits.keyword, keyword),
			),
		);
};

const clearUnusedRoleLimits = async (guildId: string, keyword: string) => {
	if (await isKeywordInUse(guildId, keyword)) return;

	await clearRoleLimits(guildId, keyword);
};

export const listAutoReplyBlacklist = (guildId: string) => {
	return db.query.autoReplyBlacklist.findMany({ where: { guildId } });
};

export const blacklistAutoReplyChannel = (
	guildId: string,
	channelId: string,
) => {
	return db
		.insert(autoReplyBlacklist)
		.values({ guildId, channelId })
		.onConflictDoNothing()
		.returning();
};

export const unblacklistAutoReplyChannel = (
	guildId: string,
	channelId: string,
) => {
	return db
		.delete(autoReplyBlacklist)
		.where(
			and(
				eq(autoReplyBlacklist.guildId, guildId),
				eq(autoReplyBlacklist.channelId, channelId),
			),
		)
		.returning();
};

const isAutoReplyBlacklisted = async ({ channel }: Message<true>) => {
	const blacklist = await listAutoReplyBlacklist(channel.guildId);

	return blacklist.some(
		({ channelId }) =>
			channelId === channel.id ||
			(channel.isThread() && channelId === channel.parentId),
	);
};

const isAllowedForAuthor = (
	{ member }: Message<true>,
	roleLimits: RoleLimits | undefined,
) => {
	if (!roleLimits) return true;

	const { whitelistRoleIds, blacklistRoleIds } = roleLimits;
	const hasRole = (roleId: string) => member?.roles.cache.has(roleId);

	if (blacklistRoleIds.some(hasRole)) return false;
	if (!whitelistRoleIds.length) return true;

	return whitelistRoleIds.some(hasRole);
};

const filterValid = (auto: {
	latest: Date | null;
	cooldown: number;
	chance: number;
}) => {
	const cooldownValid =
		Date.now() - +(auto.latest ?? 0) >= auto.cooldown * 1e3 * 60;
	const chanceValid = Math.random() * 100 <= auto.chance;

	return cooldownValid && chanceValid;
};

const replyWithImages = async (message: Message<true>, reply: string) => {
	const { text, imageLinks } = extractImageLinks(reply);
	if (!imageLinks.length) return message.reply(reply);

	try {
		const files = await Promise.all(imageLinks.map(downloadImage));

		return await message.reply({ content: text, files });
	} catch (error) {
		container.logger.error("auto-reply image upload failed", error);

		return message.reply(reply);
	}
};

const sendAutoReply = async (
	message: Message<true>,
	roleLimits: Map<string, RoleLimits>,
) => {
	const autoReplies = (await listAutoReplies(message.guildId))
		.filter(({ keyword }) =>
			isAllowedForAuthor(message, roleLimits.get(keyword)),
		)
		.filter(filterValid);
	const matches = findKeywordMatches(message.content, autoReplies);

	const [longestMatch] = matches.toSorted(
		(a, b) => b.keyword.length - a.keyword.length,
	);
	if (!longestMatch) return;

	triggerAutoReply(longestMatch.guildId, longestMatch.keyword);
	await replyWithImages(message, longestMatch.reply);
};

const sendAutoReactions = async (
	message: Message<true>,
	roleLimits: Map<string, RoleLimits>,
) => {
	const autoReactions = (await listAutoReactions(message.guildId))
		.filter(({ keyword }) =>
			isAllowedForAuthor(message, roleLimits.get(keyword)),
		)
		.filter(filterValid);
	const matches = findKeywordMatches(message.content, autoReactions);

	for (const match of matches) {
		triggerAutoReaction(match.guildId, match.keyword, match.emoji);
		await message
			.react(match.emoji)
			.catch((error) => container.logger.error("auto-react failed", error));
	}
};

export const handleAutoReply = async (message: Message) => {
	if (!message.inGuild()) return;
	if (await isAutoReplyBlacklisted(message)) return;

	const roleLimits = await getRoleLimitsByKeyword(message.guildId);

	await Promise.all([
		sendAutoReply(message, roleLimits),
		sendAutoReactions(message, roleLimits),
	]);
};
