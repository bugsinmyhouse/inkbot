import { PaginatedMessage } from "@sapphire/discord.js-utilities";
import { chunk } from "@sapphire/utilities";
import {
	ButtonStyle,
	type ChatInputCommandInteraction,
	ComponentType,
	MessageFlags,
} from "discord.js";

export const replyPaginatedList = async (
	interaction: ChatInputCommandInteraction,
	title: string,
	lines: string[],
	emptyMessage: string,
) => {
	if (!lines.length) {
		return interaction.reply({
			content: emptyMessage,
			flags: MessageFlags.Ephemeral,
		});
	}

	const pages = chunk(lines, 20);
	if (pages.length === 1) {
		return interaction.reply({
			embeds: [{ title, description: lines.join("\n") }],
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
			embed.setTitle(title).setDescription(page.join("\n")),
		);
	}
	return paginatedMsg.run(interaction);
};
