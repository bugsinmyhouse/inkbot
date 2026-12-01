import {
	type ApplicationCommandRegistry,
	type Args,
	type Awaitable,
	Command,
	type MessageCommand,
} from "@sapphire/framework";
import { Subcommand } from "@sapphire/plugin-subcommands";
import {
	type ApplicationCommandOption,
	ApplicationCommandOptionType,
	type ChatInputCommandInteraction,
	EmbedBuilder,
	type Message,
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

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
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

	public override async messageRun(
		message: Message,
		args: Args,
		context: MessageCommand.RunContext,
	) {
		// mention prefixes render as raw <@id> inside code blocks
		const prefix = context.commandPrefix.startsWith("<@")
			? `@${this.container.client.user?.username} `
			: context.commandPrefix;
		const commandName = (await args.pickResult("string")).unwrapOr(null);
		if (commandName) {
			const command = this.container.stores
				.get("commands")
				.get(commandName.toLowerCase());
			if (!command?.supportsMessageCommands()) {
				return message.reply(`command \`${commandName}\` not found`);
			}

			return message.reply({
				embeds: [this._getCommandEmbed(command, prefix)],
			});
		}

		return message.reply({ embeds: [this._getCommandListEmbed(prefix)] });
	}

	// prefix is only set for message commands; slash commands get "/" and no aliases
	private _getCommandEmbed(command: Command, prefix?: string): EmbedBuilder {
		// annoying that i have to fetch these from the application command cache
		// because sapphire doesn't store them on the subcommand class but Whatever.  Fine.
		const appOptions =
			this.container.client.application?.commands.cache.find(
				(appCommand) => appCommand.name === command.name,
			)?.options ?? [];
		const args = this._getArguments(appOptions);

		const embed = new EmbedBuilder()
			.setTitle(
				`\`${prefix ?? "/"}${[command.name, ...args.map((arg) => arg.usage)].join(" ")}\``,
			)
			.setDescription(command.description || "no description found");

		if (prefix !== undefined && command.aliases.length > 0) {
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
				const usage = `\`${prefix ?? "/"}${[command.name, ...path, ...subArgs].join(" ")}\``;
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

	private _getCommandListEmbed(prefix?: string): EmbedBuilder {
		const commandsStore = this.container.stores.get("commands");

		const embed = new EmbedBuilder()
			.setTitle("available commands")
			.setDescription(
				`use \`${prefix ?? "/"}help <command>\` for more information on a specific command.`,
			);

		const categories = new Map<string, string[]>();
		for (const command of commandsStore.values()) {
			if (prefix !== undefined && !command.supportsMessageCommands()) continue;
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
