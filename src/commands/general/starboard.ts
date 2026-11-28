import { ApplicationCommandRegistry, Awaitable } from "@sapphire/framework";
import { Subcommand } from "@sapphire/plugin-subcommands";
import {
	ChannelType,
	InteractionContextType,
	MessageFlags,
	parseEmoji,
	PermissionFlagsBits,
} from "discord.js";

import { updateGuildSettings } from "~actions/guildSettings";
import {
	blacklistChannel,
	listBlacklistedChannels,
	listStarboardEmojis,
	removeStarboardEmoji,
	setStarboardEmoji,
	unblacklistChannel,
} from "~actions/starboard";

export class StarboardCommand extends Subcommand {
	public constructor(
		context: Subcommand.LoaderContext,
		options: Subcommand.Options,
	) {
		super(context, {
			...options,
			name: "starboard",
			description: "changes settings related to the starboard",
			subcommands: [
				{
					name: "channel",
					chatInputRun: "chatInputChannel",
				},
				{
					name: "enabled",
					chatInputRun: "chatInputEnabled",
				},
				{
					name: "emoji",
					type: "group",
					entries: [
						{ name: "set", chatInputRun: "chatInputEmojiSet" },
						{ name: "remove", chatInputRun: "chatInputEmojiRemove" },
						{ name: "list", chatInputRun: "chatInputEmojiList" },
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
							.setName("channel")
							.setDescription("sets the starboard channel")
							.addChannelOption((option) => {
								return option
									.setName("channel")
									.setDescription("channel to set as the starboard")
									.addChannelTypes([ChannelType.GuildText])
									.setRequired(true);
							});
					})
					.addSubcommand((command) => {
						return command
							.setName("enabled")
							.setDescription("enables or disables the starboard")
							.addBooleanOption((option) => {
								return option
									.setName("enabled")
									.setDescription("whether the starboard is enabled")
									.setRequired(true);
							});
					})
					.addSubcommandGroup((group) => {
						return group
							.setName("emoji")
							.setDescription("manages which emojis post to the starboard")
							.addSubcommand((command) => {
								return command
									.setName("set")
									.setDescription("adds an emoji or changes its threshold")
									.addStringOption((option) => {
										return option
											.setName("emoji")
											.setDescription("emoji to react with")
											.setRequired(true);
									})
									.addIntegerOption((option) => {
										return option
											.setName("threshold")
											.setDescription(
												"reactions needed to post to the starboard",
											)
											.setMinValue(1)
											.setRequired(true);
									});
							})
							.addSubcommand((command) => {
								return command
									.setName("remove")
									.setDescription(
										"stops an emoji from posting to the starboard",
									)
									.addStringOption((option) => {
										return option
											.setName("emoji")
											.setDescription("emoji to remove")
											.setRequired(true);
									});
							})
							.addSubcommand((command) => {
								return command
									.setName("list")
									.setDescription("lists emojis that post to the starboard");
							});
					})
					.addSubcommandGroup((group) => {
						return group
							.setName("blacklist")
							.setDescription(
								"manages channels that can't post to the starboard",
							)
							.addSubcommand((command) => {
								return command
									.setName("add")
									.setDescription(
										"stops a channel from posting to the starboard",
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
									.setDescription("lets a channel post to the starboard again")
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
					// prod
					"1576071809961295923",
					// rin dev
					"1575620805138587834",
				],
			},
		);
	}

	public async chatInputChannel(
		interaction: Subcommand.ChatInputCommandInteraction,
	) {
		if (!interaction.inGuild()) return;

		const channel = interaction.options.getChannel("channel", true, [
			ChannelType.GuildText,
		]);
		await updateGuildSettings(interaction.guildId, {
			starboardChannelId: channel.id,
		});

		return interaction.reply({
			content: `starboard channel set to ${channel}`,
			flags: MessageFlags.Ephemeral,
		});
	}

	public async chatInputEnabled(
		interaction: Subcommand.ChatInputCommandInteraction,
	) {
		if (!interaction.inGuild()) return;

		const enabled = interaction.options.getBoolean("enabled", true);
		await updateGuildSettings(interaction.guildId, {
			starboardEnabled: enabled,
		});

		return interaction.reply({
			content: `starboard ${enabled ? "enabled" : "disabled"}`,
			flags: MessageFlags.Ephemeral,
		});
	}

	public async chatInputEmojiSet(
		interaction: Subcommand.ChatInputCommandInteraction,
	) {
		if (!interaction.inGuild()) return;

		const input = interaction.options.getString("emoji", true);
		const emoji = this._toEmojiKey(input);
		if (!emoji) {
			return interaction.reply({
				content: "that isn't an emoji",
				flags: MessageFlags.Ephemeral,
			});
		}

		const threshold = interaction.options.getInteger("threshold", true);
		await setStarboardEmoji(interaction.guildId, emoji, threshold);

		return interaction.reply({
			content: `${input} will post to the starboard at ${threshold} reactions`,
			flags: MessageFlags.Ephemeral,
		});
	}

	public async chatInputEmojiRemove(
		interaction: Subcommand.ChatInputCommandInteraction,
	) {
		if (!interaction.inGuild()) return;

		const input = interaction.options.getString("emoji", true);
		const emoji = this._toEmojiKey(input);
		const removed = emoji
			? await removeStarboardEmoji(interaction.guildId, emoji)
			: [];

		return interaction.reply({
			content: removed.length
				? `${input} removed from the starboard`
				: `${input} isn't a starboard emoji`,
			flags: MessageFlags.Ephemeral,
		});
	}

	public async chatInputEmojiList(
		interaction: Subcommand.ChatInputCommandInteraction,
	) {
		if (!interaction.inGuild()) return;

		const emojis = await listStarboardEmojis(interaction.guildId);
		// custom emojis are stored by id, unicode ones by the emoji itself
		const lines = emojis.map(({ emoji, threshold }) => {
			const display = /^\d+$/.test(emoji)
				? (this.container.client.emojis.cache.get(emoji)?.toString() ??
					`<:_:${emoji}>`)
				: emoji;
			return `${display} — ${threshold}`;
		});

		return interaction.reply({
			content: lines.length
				? `starboard emojis:\n${lines.join("\n")}`
				: "no starboard emojis set",
			flags: MessageFlags.Ephemeral,
		});
	}

	public async chatInputBlacklistAdd(
		interaction: Subcommand.ChatInputCommandInteraction,
	) {
		if (!interaction.inGuild()) return;

		const channel = interaction.options.getChannel("channel", true);
		const added = await blacklistChannel(interaction.guildId, channel.id);

		return interaction.reply({
			content: added.length
				? `${channel} blacklisted from the starboard`
				: `${channel} is already blacklisted`,
			flags: MessageFlags.Ephemeral,
		});
	}

	public async chatInputBlacklistRemove(
		interaction: Subcommand.ChatInputCommandInteraction,
	) {
		if (!interaction.inGuild()) return;

		const channel = interaction.options.getChannel("channel", true);
		const removed = await unblacklistChannel(interaction.guildId, channel.id);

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

		const channels = await listBlacklistedChannels(interaction.guildId);

		return interaction.reply({
			content: channels.length
				? `blacklisted channels:\n${channels.map(({ channelId }) => `<#${channelId}>`).join("\n")}`
				: "no channels blacklisted",
			flags: MessageFlags.Ephemeral,
		});
	}

	private _toEmojiKey(input: string) {
		const trimmed = input.trim();
		if (/^<a?:\w+:\d+>$/.test(trimmed)) return parseEmoji(trimmed)?.id ?? null;
		return /^\p{RGI_Emoji}$/v.test(trimmed) ? trimmed : null;
	}
}
