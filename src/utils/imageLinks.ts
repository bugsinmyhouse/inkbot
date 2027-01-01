import { basename } from "node:path";

import { AttachmentBuilder } from "discord.js";

const DOWNLOAD_TIMEOUT_MS = 10_000;

// only links standing on their own, so markdown links and <links> stay as text
const STANDALONE_LINK = /(?<!\S)https?:\/\/\S+/gi;
const IMAGE_FILE_LINK =
	/^https?:\/\/[^?#]+\/[^/?#]+\.(?:png|jpe?g|gif|webp|avif)(?:[?#]|$)/i;

// web pages that show one gif and name its file in an og:image tag
const GIF_PAGE_LINKS = [
	/^https?:\/\/(?:www\.)?tenor\.com\/(?:[\w-]+\/)?view\/[^/]/i,
	/^https?:\/\/(?:www\.)?tenor\.com\/\w+\.gif(?:[?#]|$)/i,
	/^https?:\/\/(?:www\.)?giphy\.com\/gifs\/[^/]/i,
];
const PAGE_GIF = /<meta[^>]*property="og:image"[^>]*content="([^"]+\.gif)"/i;

const isGifPageLink = (link: string) => {
	return GIF_PAGE_LINKS.some((pattern) => pattern.test(link));
};

const isImageLink = (link: string) => {
	return IMAGE_FILE_LINK.test(link) || isGifPageLink(link);
};

export const extractImageLinks = (input: string) => {
	const links = input.match(STANDALONE_LINK) ?? [];
	const imageLinks = links.filter(isImageLink);

	const text = input
		.replace(STANDALONE_LINK, (link) => (isImageLink(link) ? "" : link))
		.trim();

	return { text, imageLinks };
};

const fetchLink = async (link: string) => {
	const response = await fetch(link, {
		signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
	});
	if (!response.ok) {
		throw new Error(`${link} failed with status ${response.status}`);
	}

	return response;
};

const findPageGif = async (pageLink: string) => {
	const response = await fetchLink(pageLink);
	const html = await response.text();

	const gifLink = html.match(PAGE_GIF)?.[1];
	if (!gifLink) throw new Error(`no gif found on ${pageLink}`);

	return gifLink;
};

export const downloadImage = async (link: string) => {
	const fileLink = isGifPageLink(link) ? await findPageGif(link) : link;
	const response = await fetchLink(fileLink);

	const contentType = response.headers.get("content-type");
	if (!contentType?.startsWith("image/")) {
		throw new Error(`expected an image at ${fileLink}, got ${contentType}`);
	}

	const data = Buffer.from(await response.arrayBuffer());
	const fileName = basename(new URL(fileLink).pathname);

	return new AttachmentBuilder(data, { name: fileName });
};
