/** The FODIP name and logo are shown for the demonstration: this line says what the product is not. */
export const PRODUCT_NOTICE = 'Produit DSIG Consulting en qualification. Ce site n’est pas le portail officiel du FODIP.';

export default function ProductNotice() {
  return <span data-testid="product-notice">{PRODUCT_NOTICE}</span>;
}
