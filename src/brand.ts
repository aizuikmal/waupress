// The only place the product name and logo live. Forks rename here.
const logoSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 84 84"><circle cx="42" cy="42" r="42" fill="#1e1e1e"/><text x="42" y="52" font-family="Georgia,serif" font-size="30" font-weight="bold" fill="#fff" text-anchor="middle">wau</text></svg>`;

export const brand = {
	name: 'WauPress',
	url: 'https://github.com/aizuikmal/waupress',
	// Shown where WordPress shows its logo (login screen). 84x84.
	logo: `data:image/svg+xml,${encodeURIComponent(logoSvg)}`,
};
