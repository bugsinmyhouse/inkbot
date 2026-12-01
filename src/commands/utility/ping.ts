import { isMessageInstance } from "@sapphire/discord.js-utilities";
import {
	type ApplicationCommandRegistry,
	type Awaitable,
	Command,
} from "@sapphire/framework";
import {
	type ChatInputCommandInteraction,
	type Message,
	MessageFlags,
} from "discord.js";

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

	public override async chatInputRun(interaction: ChatInputCommandInteraction) {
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

	public override async messageRun(message: Message) {
		const msg = await message.reply("ping...");
		const diff = msg.createdTimestamp - message.createdTimestamp;
		const ping = Math.round(this.container.client.ws.ping);
		return msg.edit(`pong! round trip: ${diff}ms, heartbeat: ${ping}ms`);
	}
}
