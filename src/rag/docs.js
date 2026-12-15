// The made-up shop's help pages: the private knowledge the model has never seen.
export const SHOP = 'Brightcart';
export const EMB_ID = 'Xenova/all-MiniLM-L6-v2'; // meaning model: text -> 384 numbers (about 23 MB)
export const LLM_ID = 'onnx-community/Qwen3-0.6B-ONNX'; // chat model that plans and answers (about 620 MB)

export const PAGES = [
  { id: 'returns', title: 'Returns & refunds', icon: '↩', color: '#7c9cff', paras: [
    'You can return any item within {DAYS} days of delivery. Items must be unused and in their original box. Start a return from Your Orders and print the free return label.',
    'Refunds go to your original payment method. The money arrives within 5 business days after the returned item reaches our warehouse.',
    'Sale items marked Final Sale cannot be returned. Opened headphones and earbuds can be exchanged but not refunded, for hygiene reasons.',
  ] },
  { id: 'shipping', title: 'Shipping & delivery', icon: '🚚', color: '#5fd8f2', paras: [
    'Standard delivery takes 3 to 5 business days. It is free on orders over $50. Smaller orders pay $4.99 for delivery.',
    'Express delivery arrives the next business day if you order before 2 pm. Express delivery costs $12.99.',
    'We ship to the United States, Canada and the United Kingdom. We do not ship to any other country yet.',
    'If your parcel arrives damaged, send us a photo within 48 hours. We will send a free replacement or give a full refund.',
  ] },
  { id: 'orders', title: 'Orders & payment', icon: '💳', color: '#b18cff', paras: [
    'You can change or cancel an order within 1 hour of placing it. After that, the order is already being packed and cannot be changed.',
    'We accept Visa, Mastercard, PayPal and Apple Pay. We do not accept cash on delivery or cheques.',
    'If you find a lower price at another store within 14 days of buying, we will refund the difference.',
  ] },
  { id: 'rewards', title: 'Rewards & help', icon: '🎁', color: '#f2b740', paras: [
    'Members earn 1 point for every $1 they spend. 100 points can be used as $5 off the next order.',
    'Gift cards never expire. Gift cards cannot be exchanged for cash.',
    'Our support team answers chat and phone Monday to Friday, 8 am to 8 pm. On weekends, chat is open from 10 am to 4 pm.',
  ] },
];

// "Update the documents": the return window changes. No retraining, just new text.
export const DAYS = { old: 30, new: 60 };

export const SIZES = {
  sentence: { label: 'Small', hint: '1 sentence' },
  paragraph: { label: 'Medium', hint: '1 paragraph' },
  page: { label: 'Large', hint: 'whole page' },
};

// Cut the pages into pieces ("chunks"). Each chunk keeps where it came from, for citations.
export function chunk(size, updated) {
  const out = [];
  for (const p of PAGES) {
    const paras = p.paras.map(t => t.replace('{DAYS}', updated ? DAYS.new : DAYS.old));
    const add = (text, para) => out.push({ i: out.length, page: p.id, title: p.title, color: p.color, para, text });
    if (size === 'page') add(paras.join(' '), -1);
    else paras.forEach((t, k) => {
      if (size === 'paragraph') add(t, k);
      else t.split(/(?<=[.?!])\s+(?=[A-Z0-9])/).forEach(s => add(s, k));
    });
  }
  return out;
}

// Each preset shows one idea: plain lookup, meaning not keywords, a "no" the model would otherwise guess wrong,
// two questions in one (the agent plans two searches), and a question the pages can't answer (the agent retries, then hands over).
export const PRESETS = [
  'How many days do I have to return an item?',
  'My parcel came broken. What should I do?',
  'Do you deliver to Australia?',
  'Can I pay with PayPal, and how fast is express delivery?',
  'How long until I get my money back?',
  'Do you give student discounts?',
];
