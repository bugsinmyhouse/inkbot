import {
	ApplicationCommandRegistry,
	Awaitable,
	ChatInputCommand,
	Command,
	ContextMenuCommand,
} from "@sapphire/framework";
import {
	ApplicationCommandType,
	ChatInputCommandInteraction,
	ContextMenuCommandInteraction,
	EmbedBuilder,
	Message,
} from "discord.js";

export class EightBallCommand extends Command {
	public constructor(context: Command.LoaderContext, options: Command.Options) {
		super(context, {
			...options,
			name: "8ball",
			description: "ask the magic 8 ball a question",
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
					.addStringOption((option) => {
						return option
							.setName("message")
							.setDescription("question to ask the magic 8 ball")
							.setRequired(true)
							.setMaxLength(4096);
					});
			},
			{
				idHints: [
					// rin dev
					"1575316501928615997",
				],
			},
		);

		registry.registerContextMenuCommand(
			(builder) => {
				return builder
					.setName(this.name)
					.setType(ApplicationCommandType.Message);
			},
			{
				idHints: [
					// prod
					"1576071807713411143",
					// rin dev
					"1575397308726640700",
				],
			},
		);
	}

	public override chatInputRun(
		interaction: ChatInputCommandInteraction,
		context: ChatInputCommand.RunContext,
	) {
		const userMsg = interaction.options.getString("message", true);

		return interaction.reply({
			embeds: [
				new EmbedBuilder()
					.setAuthor({
						name: interaction.user.displayName,
						iconURL: interaction.user.displayAvatarURL(),
					})
					.setDescription(userMsg),
				new EmbedBuilder()
					.setAuthor({
						name: "8 ball",
						iconURL: "https://i.imgur.com/5tk7x8K.jpeg",
					})
					.setDescription(this._getResponse()),
			],
		});
	}

	public override contextMenuRun(
		interaction: ContextMenuCommandInteraction,
		context: ContextMenuCommand.RunContext,
	) {
		return interaction.reply({
			embeds: [
				new EmbedBuilder()
					.setAuthor({
						name: "8 ball",
						iconURL: "https://i.imgur.com/5tk7x8K.jpeg",
					})
					.setDescription(this._getResponse()),
			],
		});
	}

	private _RESPONSES: string[] = [
		// positive
		"It is certain.",
		"It is decidedly so.",
		"Without a doubt.",
		"Yes, definitely.",
		"You may rely on it.",
		"As I see it, yes.",
		"Most likely.",
		"Outlook good.",
		"Yes.",
		"Signs point to yes.",
		// neutral
		"Reply hazy, try again.",
		"Ask again later.",
		"Better not tell you now.",
		"Cannot predict now.",
		"Concentrate and ask again.",
		"I don't know .... That's scairy ....",
		// negative
		"Don't count on it.",
		"My reply is no.",
		"My sources say no.",
		"Outlook not so good.",
		"Very doubtful.",
	];

	private _getResponse(): string {
		const idx = Math.floor(Math.random() * this._RESPONSES.length);
		return this._RESPONSES[idx];
	}
}
