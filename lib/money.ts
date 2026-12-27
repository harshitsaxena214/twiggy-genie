export const toPaise = (rupees: number) => Math.round(rupees * 100);
export const toRupees = (paise: number) => paise / 100;
export const rupees = (amount: number) => `₹${amount.toLocaleString("en-IN")}`;
