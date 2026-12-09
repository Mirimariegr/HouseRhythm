/**
 * Alimentos básicos (sin marca) con valores aproximados por 100 g / 100 ml o por unidad.
 * Fuente orientativa: tablas de composición habituales (BEDCA / USDA), redondeados.
 * [nombre, kcal, proteína, hidratos, grasa, por, ración, nombre de la ración, sección de la compra]
 */
type Row = [string, number, number, number, number, 'g' | 'ml' | 'ud', number, string, string];

const FV = 'Fruta y verdura';
const CP = 'Carne y pescado';
const LH = 'Lácteos y huevos';
const DS = 'Despensa';
const PN = 'Panadería';
const BB = 'Bebidas';
const CG = 'Congelados';

export const FOOD_BASE: Row[] = [
  // Fruta
  ['Manzana', 52, 0.3, 14, 0.2, 'g', 180, '1 mediana', FV],
  ['Plátano', 89, 1.1, 23, 0.3, 'g', 120, '1 mediano', FV],
  ['Naranja', 47, 0.9, 12, 0.1, 'g', 160, '1 mediana', FV],
  ['Mandarina', 53, 0.8, 13, 0.3, 'g', 80, '1 unidad', FV],
  ['Pera', 57, 0.4, 15, 0.1, 'g', 170, '1 mediana', FV],
  ['Fresas', 32, 0.7, 7.7, 0.3, 'g', 150, '1 cuenco', FV],
  ['Uvas', 69, 0.7, 18, 0.2, 'g', 100, '1 racimo pequeño', FV],
  ['Kiwi', 61, 1.1, 15, 0.5, 'g', 75, '1 unidad', FV],
  ['Melón', 34, 0.8, 8, 0.2, 'g', 200, '1 tajada', FV],
  ['Sandía', 30, 0.6, 7.6, 0.2, 'g', 250, '1 tajada', FV],
  ['Piña', 50, 0.5, 13, 0.1, 'g', 150, '2 rodajas', FV],
  ['Arándanos', 57, 0.7, 14, 0.3, 'g', 100, '1 cuenco', FV],
  ['Aguacate', 160, 2, 8.5, 15, 'g', 100, '½ unidad', FV],
  // Verdura
  ['Tomate', 18, 0.9, 3.9, 0.2, 'g', 120, '1 mediano', FV],
  ['Lechuga', 15, 1.4, 2.9, 0.2, 'g', 80, '1 plato', FV],
  ['Pepino', 15, 0.7, 3.6, 0.1, 'g', 150, '½ unidad', FV],
  ['Zanahoria', 41, 0.9, 10, 0.2, 'g', 70, '1 mediana', FV],
  ['Cebolla', 40, 1.1, 9, 0.1, 'g', 110, '1 mediana', FV],
  ['Ajo', 149, 6.4, 33, 0.5, 'g', 5, '1 diente', FV],
  ['Pimiento', 26, 1, 6, 0.3, 'g', 150, '1 unidad', FV],
  ['Calabacín', 17, 1.2, 3.1, 0.3, 'g', 200, '1 unidad', FV],
  ['Berenjena', 25, 1, 6, 0.2, 'g', 250, '1 unidad', FV],
  ['Brócoli', 34, 2.8, 7, 0.4, 'g', 150, '1 plato', FV],
  ['Espinacas', 23, 2.9, 3.6, 0.4, 'g', 100, '1 plato', FV],
  ['Champiñones', 22, 3.1, 3.3, 0.3, 'g', 100, '1 bandeja pequeña', FV],
  ['Judías verdes', 31, 1.8, 7, 0.2, 'g', 150, '1 plato', FV],
  ['Patata', 77, 2, 17, 0.1, 'g', 200, '1 mediana', FV],
  ['Boniato', 86, 1.6, 20, 0.1, 'g', 200, '1 mediano', FV],
  ['Limón', 29, 1.1, 9, 0.3, 'g', 60, '1 unidad', FV],
  // Carne, pescado
  ['Pechuga de pollo', 110, 23, 0, 1.6, 'g', 150, '1 filete', CP],
  ['Muslo de pollo', 177, 18, 0, 11, 'g', 120, '1 muslo', CP],
  ['Pavo (filete)', 104, 24, 0, 1, 'g', 150, '1 filete', CP],
  ['Ternera magra', 131, 21, 0, 5, 'g', 150, '1 filete', CP],
  ['Carne picada mixta', 250, 17, 0, 20, 'g', 125, '1 ración', CP],
  ['Lomo de cerdo', 143, 21, 0, 6, 'g', 150, '1 filete', CP],
  ['Jamón serrano', 241, 31, 0, 13, 'g', 30, '3 lonchas', CP],
  ['Jamón cocido', 110, 18, 1, 3.5, 'g', 40, '2 lonchas', CP],
  ['Chorizo', 455, 24, 2, 38, 'g', 30, '1 ración', CP],
  ['Salmón', 208, 20, 0, 13, 'g', 150, '1 lomo', CP],
  ['Merluza', 86, 17, 0, 1.8, 'g', 150, '1 filete', CP],
  ['Bacalao', 82, 18, 0, 0.7, 'g', 150, '1 lomo', CP],
  ['Atún en lata (al natural)', 116, 26, 0, 1, 'g', 60, '1 lata', DS],
  ['Atún en aceite (escurrido)', 198, 29, 0, 8, 'g', 60, '1 lata', DS],
  ['Gambas', 85, 20, 0, 0.5, 'g', 100, '1 ración', CP],
  ['Sardinas en lata', 208, 25, 0, 11, 'g', 80, '1 lata', DS],
  // Lácteos y huevos
  ['Huevo', 72, 6.3, 0.4, 5, 'ud', 1, '1 huevo', LH],
  ['Leche entera', 64, 3.2, 4.7, 3.6, 'ml', 250, '1 vaso', LH],
  ['Leche semidesnatada', 46, 3.2, 4.8, 1.6, 'ml', 250, '1 vaso', LH],
  ['Leche desnatada', 35, 3.4, 4.9, 0.1, 'ml', 250, '1 vaso', LH],
  ['Bebida de avena', 45, 0.5, 7, 1.5, 'ml', 250, '1 vaso', LH],
  ['Yogur natural', 61, 3.5, 4.7, 3.2, 'g', 125, '1 yogur', LH],
  ['Yogur griego', 120, 3.6, 4, 10, 'g', 125, '1 yogur', LH],
  ['Yogur proteico / skyr', 62, 10, 4, 0.2, 'g', 150, '1 tarrina', LH],
  ['Queso fresco', 174, 12, 3, 13, 'g', 60, '1 tarrina pequeña', LH],
  ['Queso curado', 400, 26, 0.5, 33, 'g', 30, '3 lonchas finas', LH],
  ['Queso en lonchas', 300, 22, 1, 23, 'g', 20, '1 loncha', LH],
  ['Mozzarella', 254, 18, 2, 20, 'g', 60, '½ bola', LH],
  ['Mantequilla', 717, 0.9, 0.1, 81, 'g', 10, '1 cucharadita', LH],
  // Despensa
  ['Arroz (crudo)', 360, 7, 79, 0.6, 'g', 80, '1 plato', DS],
  ['Arroz cocido', 130, 2.7, 28, 0.3, 'g', 200, '1 plato', DS],
  ['Pasta (cruda)', 360, 12, 72, 1.5, 'g', 80, '1 plato', DS],
  ['Pasta cocida', 158, 5.8, 31, 0.9, 'g', 200, '1 plato', DS],
  ['Lentejas (crudas)', 336, 24, 49, 1.5, 'g', 70, '1 plato', DS],
  ['Garbanzos cocidos', 139, 7.6, 23, 2.6, 'g', 200, '1 plato', DS],
  ['Alubias cocidas', 110, 7, 16, 0.5, 'g', 200, '1 plato', DS],
  ['Copos de avena', 372, 13, 60, 7, 'g', 40, '4 cucharadas', DS],
  ['Cereales de desayuno', 380, 7, 84, 1.5, 'g', 30, '1 cuenco', DS],
  ['Harina de trigo', 364, 10, 76, 1, 'g', 100, '100 g', DS],
  ['Azúcar', 400, 0, 100, 0, 'g', 8, '1 cucharadita', DS],
  ['Miel', 304, 0.3, 82, 0, 'g', 15, '1 cucharada', DS],
  ['Aceite de oliva', 884, 0, 0, 100, 'ml', 10, '1 cucharada', DS],
  ['Tomate frito', 75, 1.5, 9, 3.5, 'g', 60, '3 cucharadas', DS],
  ['Mayonesa', 680, 1, 1, 75, 'g', 15, '1 cucharada', DS],
  ['Ketchup', 110, 1.2, 25, 0.2, 'g', 15, '1 cucharada', DS],
  ['Frutos secos (mezcla)', 610, 20, 15, 54, 'g', 30, '1 puñado', DS],
  ['Almendras', 579, 21, 22, 50, 'g', 30, '1 puñado', DS],
  ['Nueces', 654, 15, 14, 65, 'g', 30, '1 puñado', DS],
  ['Crema de cacahuete', 588, 25, 20, 50, 'g', 15, '1 cucharada', DS],
  ['Chocolate negro 70%', 580, 8, 35, 42, 'g', 20, '2 onzas', DS],
  ['Galletas María', 440, 7, 75, 12, 'ud', 1, '1 galleta', DS],
  ['Patatas fritas (bolsa)', 536, 7, 53, 34, 'g', 30, '1 bolsa pequeña', DS],
  ['Aceitunas', 145, 1, 4, 15, 'g', 30, '1 puñado', DS],
  ['Hummus', 166, 8, 14, 10, 'g', 50, '2 cucharadas', DS],
  // Panadería
  ['Pan de barra', 270, 9, 55, 1.5, 'g', 60, '1 trozo', PN],
  ['Pan integral', 245, 9, 45, 3, 'g', 60, '1 trozo', PN],
  ['Pan de molde', 265, 8, 49, 3.5, 'g', 30, '1 rebanada', PN],
  ['Tostadas (biscotes)', 400, 12, 75, 5, 'ud', 1, '1 tostada', PN],
  ['Croissant', 406, 8, 46, 21, 'ud', 1, '1 unidad', PN],
  ['Tortilla de trigo (wrap)', 310, 8, 52, 8, 'ud', 1, '1 tortilla', PN],
  // Bebidas
  ['Café solo', 2, 0.1, 0, 0, 'ml', 50, '1 taza', BB],
  ['Zumo de naranja', 45, 0.7, 10, 0.2, 'ml', 200, '1 vaso', BB],
  ['Refresco de cola', 42, 0, 10.6, 0, 'ml', 330, '1 lata', BB],
  ['Refresco zero', 0, 0, 0, 0, 'ml', 330, '1 lata', BB],
  ['Cerveza', 43, 0.5, 3.6, 0, 'ml', 330, '1 lata', BB],
  ['Vino tinto', 85, 0.1, 2.6, 0, 'ml', 150, '1 copa', BB],
  // Congelados y platos
  ['Pizza (congelada)', 250, 10, 30, 10, 'g', 200, '½ pizza', CG],
  ['Guisantes', 81, 5.4, 14, 0.4, 'g', 100, '1 ración', CG],
  ['Helado', 207, 3.5, 24, 11, 'g', 70, '1 bola', CG],
  ['Tortilla de patatas', 190, 6.5, 14, 12, 'g', 150, '1 pincho grande', DS],
];
