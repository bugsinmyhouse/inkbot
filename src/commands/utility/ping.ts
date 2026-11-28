import { isMessageInstance } from "@sapphire/discord.js-utilities";
import {
	ApplicationCommandRegistry,
	Awaitable,
	ChatInputCommand,
	Command,
} from "@sapphire/framework";
import { ChatInputCommandInteraction, MessageFlags } from "discord.js";

export class PingCommand extends Command {
	public constructor(context: Command.LoaderContext, options: Command.Options) {
		super(context, {
			...options,
			name: "ping",
			description: "ping bot to see if it's alive",
		});
	}

	public override registerApplicationCommands(
		registry: ApplicationCommandRegistry,
	): Awaitable<void> {
		registry.registerChatInputCommand(
			(builder) => {
				return builder.setName(this.name).setDescription(this.description);
			},
			{
				idHints: [
					// prod
					"1576071811530236054",
					// rin dev
					"1441320895342706740",
				],
			},
		);
	}

	public override async chatInputRun(
		interaction: ChatInputCommandInteraction,
		context: ChatInputCommand.RunContext,
	) {
		const callbackResponse = await interaction.reply({
			content: "ping...",
			withResponse: true,
			flags: MessageFlags.Ephemeral,
		});
		const msg = callbackResponse.resource?.message;

		if (msg && isMessageInstance(msg)) {
			const diff = msg.createdTimestamp - interaction.createdTimestamp;
			const ping = Math.round(this.container.client.ws.ping);
			return interaction.editReply(
				`pong! round trip: ${diff}ms, heartbeat: ${ping}ms`,
			);
		}

		return interaction.editReply("failed to retrieve ping");
	}
}
