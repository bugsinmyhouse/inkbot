import {
	type ApplicationCommandRegistry,
	type Awaitable,
	Command,
} from "@sapphire/framework";
import {
	type ChatInputCommandInteraction,
	InteractionContextType,
	MessageFlags,
	PermissionFlagsBits,
} from "discord.js";

import { DEFAULT_PREFIX, updateGuildSettings } from "~actions/guildSettings";

export class PrefixCommand extends Command {
	public constructor(context: Command.LoaderContext, options: Command.Options) {
		super(context, {
			...options,
			name: "prefix",
			description: "sets the prefix for message commands",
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
					.addStringOption((option) => {
						return option
							.setName("prefix")
							.setDescription(`the new prefix (default: ${DEFAULT_PREFIX})`)
							.setRequired(true)
							.setMaxLength(16);
					})
					.addBooleanOption((option) => {
						return option
							.setName("space")
							.setDescription(
								"require a space between the prefix and command (default: false)",
							);
					});
			},
			{
				idHints: [
					// prod
					"1577161673645498413",
					// rin dev
					"1577160940510777488",
				],
			},
		);
	}

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
		if (!interaction.inGuild()) return;

		const prefix = interaction.options.getString("prefix", true);
		if (/\s/.test(prefix)) {
			return interaction.reply({
				content: "prefix can't contain spaces",
				flags: MessageFlags.Ephemeral,
			});
		}

		const storedPrefix = interaction.options.getBoolean("space")
			? `${prefix} `
			: prefix;
		await updateGuildSettings(interaction.guildId, { prefix: storedPrefix });

		return interaction.reply({
			content: `prefix set, commands now look like \`${storedPrefix}help\``,
			flags: MessageFlags.Ephemeral,
		});
	}
}
