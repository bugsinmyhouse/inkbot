import { PaginatedMessage } from "@sapphire/discord.js-utilities";
import { chunk } from "@sapphire/utilities";
import {
	type APIEmbed,
	ButtonStyle,
	type ChatInputCommandInteraction,
	ComponentType,
	type Message,
	MessageFlags,
} from "discord.js";

export const replyPaginatedList = async (
	target: ChatInputCommandInteraction | Message,
	title: string,
	lines: string[],
	ephemeral = true,
) => {
	const flags = ephemeral ? MessageFlags.Ephemeral : undefined;
	// message replies can't be ephemeral
	const reply = (options: { embeds: APIEmbed[] }) =>
		"deferReply" in target
			? target.reply({ ...options, flags })
			: target.reply(options);

	const pages = chunk(lines, 20);
	if (pages.length === 1) {
		return reply({ embeds: [{ title, description: lines.join("\n") }] });
	}

	if ("deferReply" in target) await target.deferReply({ flags });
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
	return paginatedMsg.run(target);
};
