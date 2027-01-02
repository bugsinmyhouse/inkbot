import type {
	ApplicationCommandRegistry,
	Awaitable,
} from "@sapphire/framework";
import { Subcommand } from "@sapphire/plugin-subcommands";
import { cutText } from "@sapphire/utilities";
import {
	ChannelType,
	InteractionContextType,
	MessageFlags,
	PermissionFlagsBits,
} from "discord.js";

import {
	addAutoReaction,
	blacklistAutoReplyChannel,
	clearRoleLimits,
	getRoleLimitsByKeyword,
	isKeywordInUse,
	listAutoReactions,
	listAutoReplies,
	listAutoReplyBlacklist,
	type RoleLimits,
	removeAutoReactions,
	removeAutoReply,
	setAutoReply,
	setRoleLimits,
	unblacklistAutoReplyChannel,
} from "~actions/autoReply";
import { formatEmojiKey, toEmojiKey } from "~utils/emoji";
import { MAX_KEYWORD_LENGTH, normalizeText } from "~utils/keywords";
import { replyPaginatedList } from "~utils/pagination";

const MAX_REPLY_LENGTH = 2000;
const MAX_LISTED_REPLY_LENGTH = 80;
const MAX_ROLES_LENGTH = 500;
const ROLE_MENTION = /<@&\d+>/g;

// returns null if there's anything other than role mentions
const parseRoleMentions = (input: string) => {
	const otherText = input.replace(ROLE_MENTION, "").trim();
	if (otherText) return null;

	const roleIds = input.match(/\d+/g) ?? [];
	return [...new Set(roleIds)];
};

// returns null if either option has anything other than role mentions
const getRoleLimits = ({
	options,
}: Subcommand.ChatInputCommandInteraction): RoleLimits | null => {
	const whitelistRoleIds = parseRoleMentions(
		options.getString("whitelist") ?? "",
	);
	const blacklistRoleIds = parseRoleMentions(
		options.getString("blacklist") ?? "",
	);
	if (!whitelistRoleIds || !blacklistRoleIds) return null;

	return { whitelistRoleIds, blacklistRoleIds };
};

const formatRoleMentions = (roleIds: string[]) => {
	return roleIds.map((roleId) => `<@&${roleId}>`).join(" ");
};

const formatRoleLimits = (roleLimits: RoleLimits | undefined) => {
	if (!roleLimits) return "";

	const { whitelistRoleIds, blacklistRoleIds } = roleLimits;
	const limits: string[] = [];
	if (whitelistRoleIds.length) {
		limits.push(`only for ${formatRoleMentions(whitelistRoleIds)}`);
	}
	if (blacklistRoleIds.length) {
		limits.push(`not for ${formatRoleMentions(blacklistRoleIds)}`);
	}
	return ` (${limits.join(", ")})`;
};

export class AutoReplyCommand extends Subcommand {
	public constructor(
		context: Subcommand.LoaderContext,
		options: Subcommand.Options,
	) {
		super(context, {
			...options,
			name: "autoreply",
			description: "manages keywords the bot replies or reacts to",
			subcommands: [
				{ name: "add", chatInputRun: "chatInputAdd" },
				{ name: "remove", chatInputRun: "chatInputRemove" },
				{ name: "list", chatInputRun: "chatInputList" },
				{ name: "roles", chatInputRun: "chatInputRoles" },
				{
					name: "reaction",
					type: "group",
					entries: [
						{ name: "add", chatInputRun: "chatInputReactionAdd" },
						{ name: "remove", chatInputRun: "chatInputReactionRemove" },
						{ name: "list", chatInputRun: "chatInputReactionList" },
					],
				},
				{
					name: "blacklist",
					type: "group",
					entries: [
						{ name: "add", chatInputRun: "chatInputBlacklistAdd" },
						{ name: "remove", chatInputRun: "chatInputBlacklistRemove" },
						{ name: "list", chatInputRun: "chatInputBlacklistList" },
					],
				},
			],
		});
	}

	public override registerApplicationCommands(
		registry: ApplicationCommandRegistry,
	): Awaitable<void> {
		registry.registerChatInputCommand(
			(builder) => {
				return builder
					.setName(this.name)
					.setDescription(this.description)
					.setContexts(InteractionContextType.Guild)
					.setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
					.addSubcommand((command) => {
						return command
							.setName("add")
							.setDescription(
								"adds a reply to a keyword, replacing any it already has",
							)
							.addStringOption((option) => {
								return option
									.setName("keyword")
									.setDescription("word or phrase to listen for")
									.setMaxLength(MAX_KEYWORD_LENGTH)
									.setRequired(true);
							})
							.addStringOption((option) => {
								return option
									.setName("reply")
									.setDescription("message to reply with")
									.setMaxLength(MAX_REPLY_LENGTH)
									.setRequired(true);
							})
							.addNumberOption((option) => {
								return option
									.setName("cooldown")
									.setDescription(
										"minimum time (in minutes) between triggers (0 by default)",
									)
									.setMinValue(0)
									.setRequired(false);
							})
							.addNumberOption((option) => {
								return option
									.setName("chance")
									.setDescription(
										"percent change of triggering (100 by default)",
									)
									.setMinValue(0)
									.setMaxValue(100)
									.setRequired(false);
							});
					})
					.addSubcommand((command) => {
						return command
							.setName("remove")
							.setDescription("removes a keyword's reply")
							.addStringOption((option) => {
								return option
									.setName("keyword")
									.setDescription("keyword to remove the reply from")
									.setMaxLength(MAX_KEYWORD_LENGTH)
									.setRequired(true);
							});
					})
					.addSubcommand((command) => {
						return command
							.setName("list")
							.setDescription("lists keywords and their replies");
					})
					.addSubcommand((command) => {
						return command
							.setName("roles")
							.setDescription(
								"sets which roles a keyword works for, replacing any it already has",
							)
							.addStringOption((option) => {
								return option
									.setName("keyword")
									.setDescription("keyword to set the roles of")
									.setMaxLength(MAX_KEYWORD_LENGTH)
									.setRequired(true);
							})
							.addStringOption((option) => {
								return option
									.setName("whitelist")
									.setDescription(
										"mention the roles that should be whitelisted (everyone by default)",
									)
									.setMaxLength(MAX_ROLES_LENGTH);
							})
							.addStringOption((option) => {
								return option
									.setName("blacklist")
									.setDescription(
										"mention the roles that should be blacklisted (none by default)",
									)
									.setMaxLength(MAX_ROLES_LENGTH);
							});
					})
					.addSubcommandGroup((group) => {
						return group
							.setName("reaction")
							.setDescription("manages keywords the bot reacts to")
							.addSubcommand((command) => {
								return command
									.setName("add")
									.setDescription("adds a reaction to a keyword")
									.addStringOption((option) => {
										return option
											.setName("keyword")
											.setDescription("word or phrase to listen for")
											.setMaxLength(MAX_KEYWORD_LENGTH)
											.setRequired(true);
									})
									.addStringOption((option) => {
										return option
											.setName("emoji")
											.setDescription("emoji to react with")
											.setRequired(true);
									})
									.addNumberOption((option) => {
										return option
											.setName("cooldown")
											.setDescription(
												"minimum time (in minutes) between triggers (0 by default)",
											)
											.setMinValue(0)
											.setRequired(false);
									})
									.addNumberOption((option) => {
										return option
											.setName("chance")
											.setDescription(
												"percent change of triggering (100 by default)",
											)
											.setMinValue(0)
											.setMaxValue(100)
											.setRequired(false);
									});
							})
							.addSubcommand((command) => {
								return command
									.setName("remove")
									.setDescription("removes one or all of a keyword's reactions")
									.addStringOption((option) => {
										return option
											.setName("keyword")
											.setDescription("keyword to remove reactions from")
											.setMaxLength(MAX_KEYWORD_LENGTH)
											.setRequired(true);
									})
									.addStringOption((option) => {
										return option
											.setName("emoji")
											.setDescription("emoji to remove (default: all of them)");
									});
							})
							.addSubcommand((command) => {
								return command
									.setName("list")
									.setDescription("lists keywords and their reactions");
							});
					})
					.addSubcommandGroup((group) => {
						return group
							.setName("blacklist")
							.setDescription(
								"manages channels the bot won't reply or react in",
							)
							.addSubcommand((command) => {
								return command
									.setName("add")
									.setDescription(
										"stops the bot from replying or reacting in a channel",
									)
									.addChannelOption((option) => {
										return option
											.setName("channel")
											.setDescription("channel to blacklist")
											.addChannelTypes(
												ChannelType.GuildText,
												ChannelType.GuildAnnouncement,
												ChannelType.GuildForum,
												ChannelType.GuildVoice,
											)
											.setRequired(true);
									});
							})
							.addSubcommand((command) => {
								return command
									.setName("remove")
									.setDescription(
										"lets the bot reply and react in a channel again",
									)
									.addChannelOption((option) => {
										return option
											.setName("channel")
											.setDescription("channel to unblacklist")
											.addChannelTypes(
												ChannelType.GuildText,
												ChannelType.GuildAnnouncement,
												ChannelType.GuildForum,
												ChannelType.GuildVoice,
											)
											.setRequired(true);
									});
							})
							.addSubcommand((command) => {
								return command
									.setName("list")
									.setDescription("lists blacklisted channels");
							});
					});
			},
			{
				idHints: [
					// rin dev
					"1588270906529026249",
				],
			},
		);
	}

	public async chatInputAdd(
		interaction: Subcommand.ChatInputCommandInteraction,
	) {
		if (!interaction.inGuild()) return;

		const keyword = normalizeText(
			interaction.options.getString("keyword", true),
		);
		if (!keyword) {
			return interaction.reply({
				content: "keyword can't be blank, or only links and custom emojis",
				flags: MessageFlags.Ephemeral,
			});
		}

		const reply = interaction.options.getString("reply", true).trim();
		if (!reply) {
			return interaction.reply({
				content: "reply can't be blank",
				flags: MessageFlags.Ephemeral,
			});
		}

		const cooldown = Math.max(
			0,
			interaction.options.getNumber("cooldown", false) ?? 0,
		);
		const chance = Math.max(
			0,
			Math.min(100, interaction.options.getNumber("chance", false) ?? 100),
		);

		await setAutoReply(interaction.guildId, keyword, reply, cooldown, chance);

		return interaction.reply({
			content: `added auto-reply to \`${keyword}\``,
			flags: MessageFlags.Ephemeral,
		});
	}

	public async chatInputRemove(
		interaction: Subcommand.ChatInputCommandInteraction,
	) {
		if (!interaction.inGuild()) return;

		const keyword = normalizeText(
			interaction.options.getString("keyword", true),
		);
		const removed = await removeAutoReply(interaction.guildId, keyword);

		return interaction.reply({
			content: removed.length
				? `removed \`${keyword}\`'s auto-reply`
				: `\`${keyword}\` doesn't have an auto-reply`,
			flags: MessageFlags.Ephemeral,
		});
	}

	public async chatInputList(
		interaction: Subcommand.ChatInputCommandInteraction,
	) {
		if (!interaction.inGuild()) return;

		const autoReplies = await listAutoReplies(interaction.guildId);
		if (!autoReplies.length) {
			return interaction.reply({
				content: "no auto-replies set",
				flags: MessageFlags.Ephemeral,
			});
		}

		const roleLimits = await getRoleLimitsByKeyword(interaction.guildId);
		const lines = autoReplies.map(
			({ keyword, reply }) =>
				`\`${keyword}\` — ${cutText(reply, MAX_LISTED_REPLY_LENGTH)}${formatRoleLimits(roleLimits.get(keyword))}`,
		);

		return replyPaginatedList(interaction, "auto-replies", lines);
	}

	public async chatInputRoles(
		interaction: Subcommand.ChatInputCommandInteraction,
	) {
		if (!interaction.inGuild()) return;

		const keyword = normalizeText(
			interaction.options.getString("keyword", true),
		);
		if (!(await isKeywordInUse(interaction.guildId, keyword))) {
			return interaction.reply({
				content: `\`${keyword}\` doesn't have an auto-reply or auto-reaction`,
				flags: MessageFlags.Ephemeral,
			});
		}

		const roleLimits = getRoleLimits(interaction);
		if (!roleLimits) {
			return interaction.reply({
				content:
					"whitelist and blacklist can only contain role mentions, like `@role1 @role2`",
				flags: MessageFlags.Ephemeral,
			});
		}

		const { whitelistRoleIds, blacklistRoleIds } = roleLimits;
		if (!whitelistRoleIds.length && !blacklistRoleIds.length) {
			await clearRoleLimits(interaction.guildId, keyword);

			return interaction.reply({
				content: `\`${keyword}\` works for everyone`,
				flags: MessageFlags.Ephemeral,
			});
		}

		await setRoleLimits(interaction.guildId, keyword, roleLimits);

		return interaction.reply({
			content: `set \`${keyword}\`'s roles${formatRoleLimits(roleLimits)}`,
			flags: MessageFlags.Ephemeral,
		});
	}

	public async chatInputReactionAdd(
		interaction: Subcommand.ChatInputCommandInteraction,
	) {
		if (!interaction.inGuild()) return;

		const keyword = normalizeText(
			interaction.options.getString("keyword", true),
		);
		if (!keyword) {
			return interaction.reply({
				content: "keyword can't be blank, or only links and custom emojis",
				flags: MessageFlags.Ephemeral,
			});
		}

		const input = interaction.options.getString("emoji", true);
		const emoji = toEmojiKey(input);
		if (!emoji) {
			return interaction.reply({
				content: "that isn't an emoji",
				flags: MessageFlags.Ephemeral,
			});
		}

		const isCustomEmoji = /^\d+$/.test(emoji);
		if (isCustomEmoji && !this.container.client.emojis.cache.has(emoji)) {
			return interaction.reply({
				content: "i can't use that emoji as i'm not in the server it's from",
				flags: MessageFlags.Ephemeral,
			});
		}

		const cooldown = Math.max(
			0,
			interaction.options.getNumber("cooldown", false) ?? 0,
		);
		const chance = Math.max(
			0,
			Math.min(100, interaction.options.getNumber("chance", false) ?? 100),
		);

		const added = await addAutoReaction(
			interaction.guildId,
			keyword,
			emoji,
			cooldown,
			chance,
		);

		return interaction.reply({
			content: added.length
				? `added auto-reaction to \`${keyword}\`: ${input}`
				: `\`${keyword}\` already has that auto-reaction`,
			flags: MessageFlags.Ephemeral,
		});
	}

	public async chatInputReactionRemove(
		interaction: Subcommand.ChatInputCommandInteraction,
	) {
		if (!interaction.inGuild()) return;

		const keyword = normalizeText(
			interaction.options.getString("keyword", true),
		);

		const input = interaction.options.getString("emoji");
		const emoji = input ? toEmojiKey(input) : undefined;
		if (emoji === null) {
			return interaction.reply({
				content: "that isn't an emoji",
				flags: MessageFlags.Ephemeral,
			});
		}

		const removed = await removeAutoReactions(
			interaction.guildId,
			keyword,
			emoji,
		);
		if (!removed.length) {
			return interaction.reply({
				content: `\`${keyword}\` doesn't have ${input ? "that" : "an"} auto-reaction`,
				flags: MessageFlags.Ephemeral,
			});
		}

		const removedEmojis = removed.map(({ emoji }) => formatEmojiKey(emoji));
		return interaction.reply({
			content: `removed from \`${keyword}\`: ${removedEmojis.join(" ")}`,
			flags: MessageFlags.Ephemeral,
		});
	}

	public async chatInputReactionList(
		interaction: Subcommand.ChatInputCommandInteraction,
	) {
		if (!interaction.inGuild()) return;

		const autoReactions = await listAutoReactions(interaction.guildId);
		if (!autoReactions.length) {
			return interaction.reply({
				content: "no auto-reactions set",
				flags: MessageFlags.Ephemeral,
			});
		}

		const roleLimits = await getRoleLimitsByKeyword(interaction.guildId);
		const lines = autoReactions.map(
			({ keyword, emoji }) =>
				`\`${keyword}\` — ${formatEmojiKey(emoji)}${formatRoleLimits(roleLimits.get(keyword))}`,
		);

		return replyPaginatedList(interaction, "auto-reactions", lines);
	}

	public async chatInputBlacklistAdd(
		interaction: Subcommand.ChatInputCommandInteraction,
	) {
		if (!interaction.inGuild()) return;

		const channel = interaction.options.getChannel("channel", true);
		const added = await blacklistAutoReplyChannel(
			interaction.guildId,
			channel.id,
		);

		return interaction.reply({
			content: added.length
				? `${channel} blacklisted from auto-replies`
				: `${channel} is already blacklisted`,
			flags: MessageFlags.Ephemeral,
		});
	}

	public async chatInputBlacklistRemove(
		interaction: Subcommand.ChatInputCommandInteraction,
	) {
		if (!interaction.inGuild()) return;

		const channel = interaction.options.getChannel("channel", true);
		const removed = await unblacklistAutoReplyChannel(
			interaction.guildId,
			channel.id,
		);

		return interaction.reply({
			content: removed.length
				? `${channel} removed from the blacklist`
				: `${channel} isn't blacklisted`,
			flags: MessageFlags.Ephemeral,
		});
	}

	public async chatInputBlacklistList(
		interaction: Subcommand.ChatInputCommandInteraction,
	) {
		if (!interaction.inGuild()) return;

		const blacklist = await listAutoReplyBlacklist(interaction.guildId);
		if (!blacklist.length) {
			return interaction.reply({
				content: "no channels blacklisted",
				flags: MessageFlags.Ephemeral,
			});
		}

		const lines = blacklist.map(({ channelId }) => `<#${channelId}>`);

		return replyPaginatedList(interaction, "blacklisted channels", lines);
	}
}
