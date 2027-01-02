import { PaginatedMessage } from "@sapphire/discord.js-utilities";
import {
	type APIEmbed,
	ButtonStyle,
	type ChatInputCommandInteraction,
	ComponentType,
	type Message,
	MessageFlags,
} from "discord.js";

const MAX_PAGE_LINES = 20;
// discord's embed description limit
const MAX_PAGE_LENGTH = 4096;

const splitIntoPages = (lines: string[]) => {
	const pages: string[] = [];
	let pageLines: string[] = [];

	for (const line of lines) {
		const isPageFull =
			pageLines.length === MAX_PAGE_LINES ||
			[...pageLines, line].join("\n").length > MAX_PAGE_LENGTH;
		if (isPageFull) {
			pages.push(pageLines.join("\n"));
			pageLines = [];
		}
		pageLines.push(line);
	}
	pages.push(pageLines.join("\n"));

	return pages;
};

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

	const pages = splitIntoPages(lines);
	if (pages.length === 1) {
		return reply({ embeds: [{ title, description: pages[0] }] });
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
			embed.setTitle(title).setDescription(page),
		);
	}
	return paginatedMsg.run(target);
};
