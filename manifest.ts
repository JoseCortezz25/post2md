export const manifest = {
  name: 'post2md — X favorites and Markdown',
  author: 'Alfonso Chavarro',
  description: 'Save X posts and Articles to your own favorites, copy them, or download them as Markdown. Local-only.',
  minimum_chrome_version: '123',
  // Favorites keep the full Markdown of each article, which can outgrow the default quota.
  permissions: ['storage', 'unlimitedStorage', 'sidePanel'],
  action: { default_title: 'Open favorites' },
};
