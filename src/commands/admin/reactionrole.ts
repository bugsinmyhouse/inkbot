import { PaginatedMessage } from "@sapphire/discord.js-utilities";
import { ApplicationCommandRegistry, Awaitable } from "@sapphire/framework";
import { Subcommand } from "@sapphire/plugin-subcommands";
import { chunk } from "@sapphire/utilities";
import {
	ButtonStyle,
	ComponentType,
	InteractionContextType,
	MessageFlags,
	messageLink,
	PermissionFlagsBits,
} from "discord.js";

import {
	listReactionRoles,
	removeReactionRole,
	setReactionRole,
} from "~actions/reactionRoles";
import { formatEmojiKey, toEmojiKey } from "~utils/emoji";

export class ReactionRoleCommand extends Subcommand {
	public constructor(
		context: Subcommand.LoaderContext,
		options: Subcommand.Options,
	) {
		super(context, {
			...options,
			name: "reactionrole",
			description: "manages roles given by reacting to messages",
			subcommands: [
				{ name: "add", chatInputRun: "chatInputAdd" },
				{ name: "remove", chatInputRun: "chatInputRemove" },
				{ name: "list", chatInputRun: "chatInputList" },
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
					.setDefaultMemberPermissions(PermissionFlagsBits.ManageRoles)
					.addSubcommand((command) => {
						return command
							.setName("add")
							.setDescription("gives a role to people who react to a message")
							.addStringOption((option) => {
								return option
									.setName("message")
									.setDescription("id of the message to react to")
									.setRequired(true);
							})
							.addStringOption((option) => {
								return option
									.setName("emoji")
									.setDescription("emoji to react with")
									.setRequired(true);
							})
							.addRoleOption((option) => {
								return option
									.setName("role")
									.setDescription("role to give")
									.setRequired(true);
							});
					})
					.addSubcommand((command) => {
						return command
							.setName("remove")
							.setDescription("removes a reaction role")
							.addStringOption((option) => {
								return option
									.setName("message")
									.setDescription("id of the message")
									.setRequired(true);
							})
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
							.setDescription("lists reaction roles");
					});
			},
			{
				idHints: [
					// production
					"1576360982039498853",
					// rin dev
					"1576125096118984726",
				],
			},
		);
	}

	public async chatInputAdd(
		interaction: Subcommand.ChatInputCommandInteraction,
	) {
		if (!interaction.inCachedGuild()) return;

		// i don't understand why you can only search for messages one channel at a time
		// but im just locking it to same channel as the command so i don't get api ratelimited
		const messageId = interaction.options.getString("message", true).trim();
		const message = await interaction.channel?.messages
			.fetch(messageId)
			.catch(() => null);
		if (!message) {
			return interaction.reply({
				content:
					"i couldn't find that message here — make sure you're running this command in the same channel as the message you want the reaction role on",
				flags: MessageFlags.Ephemeral,
			});
		}
		const { channelId } = message;

		const input = interaction.options.getString("emoji", true);
		const emoji = toEmojiKey(input);
		if (!emoji) {
			return interaction.reply({
				content: "that isn't an emoji",
				flags: MessageFlags.Ephemeral,
			});
		}

		const role = interaction.options.getRole("role", true);
		const botTopRole = interaction.guild.members.me?.roles.highest;
		const isOwner = interaction.guild.ownerId === interaction.member.id;
		const error =
			role.managed || role.id === interaction.guild.id
				? `${role} is managed by discord or an integration, so it can't be added`
				: !interaction.guild.members.me?.permissions.has(
							PermissionFlagsBits.ManageRoles,
						)
					? "i need the manage roles permission to give out roles"
					: !botTopRole || role.comparePositionTo(botTopRole) >= 0
						? `${role} can't be added as it's not below my highest role`
						: !isOwner &&
								role.comparePositionTo(interaction.member.roles.highest) >= 0
							? `${role} can't be added as it's not below your highest role`
							: null;
		if (error) {
			return interaction.reply({
				content: error,
				flags: MessageFlags.Ephemeral,
			});
		}

		await setReactionRole(
			interaction.guild.id,
			channelId,
			messageId,
			emoji,
			role.id,
		);

		// this fails if bot doesn't have reaction perms but it doesn't break the actual
		// functionality so i think it's better to not have the command error over it?
		const reacted = await message
			.react(emoji)
			.then(() => true)
			.catch(() => false);

		return interaction.reply({
			content: `reacting ${input} on ${messageLink(channelId, messageId, interaction.guildId)} now gives ${role}${reacted ? "" : " (i couldn't add the reaction myself, so you'll need to add it)"}`,
			flags: MessageFlags.Ephemeral,
		});
	}

	public async chatInputRemove(
		interaction: Subcommand.ChatInputCommandInteraction,
	) {
		if (!interaction.inGuild()) return;

		const messageId = interaction.options.getString("message", true).trim();
		const input = interaction.options.getString("emoji", true);
		const emoji = toEmojiKey(input);
		const removed = emoji
			? await removeReactionRole(interaction.guildId, messageId, emoji)
			: [];

		return interaction.reply({
			content: removed.length
				? `removed ${input} from message \`${messageId}\``
				: `${input} isn't a reaction role on message \`${messageId}\``,
			flags: MessageFlags.Ephemeral,
		});
	}

	public async chatInputList(
		interaction: Subcommand.ChatInputCommandInteraction,
	) {
		if (!interaction.inGuild()) return;

		const rows = await listReactionRoles(interaction.guildId);
		const lines = rows.map(
			({ channelId, messageId, emoji, roleId }) =>
				`${messageLink(channelId, messageId, interaction.guildId)} ${formatEmojiKey(emoji)} — <@&${roleId}>`,
		);

		if (!lines.length) {
			return interaction.reply({
				content: "no reaction roles set",
				flags: MessageFlags.Ephemeral,
			});
		}

		const pages = chunk(lines, 20);
		if (pages.length === 1) {
			return interaction.reply({
				embeds: [{ title: "reaction roles", description: lines.join("\n") }],
				flags: MessageFlags.Ephemeral,
			});
		}

		await interaction.deferReply({ flags: MessageFlags.Ephemeral });
		const paginatedMsg = new PaginatedMessage().setActions([
			{
				customId: "@sapphire/paginated-messages.previousPage",
				style: ButtonStyle.Primary,
				label: "←",
				type: ComponentType.Button,
				run: ({ handler }) => {
					handler.index =
						(handler.index - 1 + handler.pages.length) % handler.pages.length;
				},
			},
			{
				customId: "@sapphire/paginated-messages.nextPage",
				style: ButtonStyle.Primary,
				label: "→",
				type: ComponentType.Button,
				run: ({ handler }) => {
					handler.index = (handler.index + 1) % handler.pages.length;
				},
			},
		]);
		for (const page of pages) {
			paginatedMsg.addPageEmbed((embed) =>
				embed.setTitle("reaction roles").setDescription(page.join("\n")),
			);
		}
		return paginatedMsg.run(interaction);
	}
}
