import {
	ApplicationCommandRegistry,
	Awaitable,
	ChatInputCommand,
	Command,
} from "@sapphire/framework";
import { Subcommand } from "@sapphire/plugin-subcommands";
import {
	ApplicationCommandOption,
	ApplicationCommandOptionType,
	ChatInputCommandInteraction,
	EmbedBuilder,
	MessageFlags,
} from "discord.js";

export class HelpCommand extends Command {
	public constructor(context: Command.LoaderContext, options: Command.Options) {
		super(context, {
			...options,
			name: "help",
			aliases: ["h"],
			description: "displays a list of available commands",
		});
	}

	public override registerApplicationCommands(
		registry: ApplicationCommandRegistry,
	): Awaitable<void> {
		registry.registerChatInputCommand(
			(builder) => {
				builder
					.setName(this.name)
					.setDescription(this.description)
					.addStringOption((option) => {
						return option
							.setName("command")
							.setDescription("the specific command to show info for")
							.setRequired(false);
					});
			},
			{
				idHints: [
					// prod
					"1576071813585444864",
					// rin dev
					"1575387000922443917",
				],
			},
		);
	}

	public override async chatInputRun(
		interaction: ChatInputCommandInteraction,
		context: ChatInputCommand.RunContext,
	) {
		const commandName = interaction.options.getString("command", false);
		if (commandName) {
			const commandsStore = this.container.stores.get("commands");
			const command = commandsStore.get(commandName.toLowerCase());
			if (!command) {
				return interaction.reply({
					content: `command \`${commandName}\` not found`,
					flags: MessageFlags.Ephemeral,
				});
			}

			return interaction.reply({
				embeds: [this._getCommandEmbed(command)],
			});
		}

		return interaction.reply({ embeds: [this._getCommandListEmbed()] });
	}

	private _getCommandEmbed(command: Command): EmbedBuilder {
		// annoying that i have to fetch these from the application command cache
		// because sapphire doesn't store them on the subcommand class but Whatever.  Fine.
		const appOptions =
			this.container.client.application?.commands.cache.find(
				(appCommand) => appCommand.name === command.name,
			)?.options ?? [];
		const args = this._getArguments(appOptions);

		const embed = new EmbedBuilder()
			.setTitle(
				`\`/${[command.name, ...args.map((arg) => arg.usage)].join(" ")}\``,
			)
			.setDescription(command.description || "no description found");

		if (command.aliases.length > 0) {
			embed.addFields({
				name: "aliases",
				value: command.aliases.map((alias) => `\`${alias}\``).join(", "),
			});
		}

		if (args.length > 0) {
			embed.addFields({
				name: "arguments",
				value: args
					.map((arg) => `\`${arg.usage}\` - ${arg.description}`)
					.join("\n"),
			});
		}

		if (
			command instanceof Subcommand &&
			command.parsedSubcommandMappings.length > 0
		) {
			const getSubcommandDescription = (path: string[]) => {
				let options: readonly ApplicationCommandOption[] | undefined =
					appOptions;
				let description: string | undefined;
				for (const name of path) {
					const option: ApplicationCommandOption | undefined = options?.find(
						(o) => o.name === name,
					);
					description = option?.description;
					options = option && "options" in option ? option.options : undefined;
				}

				const subArgs = this._getArguments(options ?? []).map(
					(arg) => arg.usage,
				);
				const usage = `\`/${[command.name, ...path, ...subArgs].join(" ")}\``;
				return description ? `${usage} - ${description}` : usage;
			};

			embed.addFields({
				name: "subcommands",
				value: command.parsedSubcommandMappings
					.flatMap((mapping) =>
						mapping.type === "group"
							? mapping.entries.map((entry) =>
									getSubcommandDescription([mapping.name, entry.name]),
								)
							: [getSubcommandDescription([mapping.name])],
					)
					.join("\n"),
			});
		}

		return embed;
	}

	private _getArguments(options: readonly ApplicationCommandOption[]) {
		return options
			.filter(
				(option) =>
					option.type !== ApplicationCommandOptionType.Subcommand &&
					option.type !== ApplicationCommandOptionType.SubcommandGroup,
			)
			.map((option) => ({
				usage:
					"required" in option && option.required
						? `<${option.name}>`
						: `[${option.name}]`,
				description: option.description,
			}));
	}

	private _getCommandListEmbed(): EmbedBuilder {
		const commandsStore = this.container.stores.get("commands");

		const embed = new EmbedBuilder()
			.setTitle("available commands")
			.setDescription(
				"use `/help <command>` for more information on a specific command.",
			);

		const categories = new Map<string, string[]>();
		for (const command of commandsStore.values()) {
			const category = command.category || "general";

			if (!categories.has(category)) {
				categories.set(category, []);
			}
			categories.get(category)?.push(`\`${command.name}\``);
		}

		for (const [category, commands] of categories) {
			embed.addFields({
				name: category,
				value: commands.toSorted((a, b) => a.localeCompare(b)).join(", "),
			});
		}

		return embed;
	}
}
