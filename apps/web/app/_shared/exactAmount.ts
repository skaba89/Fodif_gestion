// The decimal string is shown as received: a float would already round the cents of a large total.
export const exactAmount = (value: string) => value.replace(/\.00$/, '').replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))(?<!,\d*)/g, ' ');
