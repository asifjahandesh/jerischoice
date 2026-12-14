export interface Product {
  id: string;
  name: string;
  category: string;
  price: number;
  discount: number; // percentage
  description: string;
  image: string;
  stock: number;
  sizes: string[];
  colors: string[];
}

export const initialProducts: Product[] = [
  {
    id: 'p1',
    name: 'Premium Oxford Cotton Shirt',
    category: 'Shirts',
    price: 1850,
    discount: 15,
    description: 'Crisp, high-quality Oxford cotton shirt suitable for office wear and smart-casual outings. Crafted in Bangladesh with finest export-grade fabrics.',
    image: '/images/cotton-shirt.jpg',
    stock: 25,
    sizes: ['M', 'L', 'XL', 'XXL'],
    colors: ['Navy Blue', 'White', 'Black']
  },
  {
    id: 'p2',
    name: 'Classic Black Panjabi with Embroidery',
    category: 'Panjabi & Ethnic',
    price: 2450,
    discount: 10,
    description: 'Elegant modern fit panjabi crafted from premium soft blended cotton. Features subtle thread-work embroidery perfect for festive and casual traditional occasions.',
    image: '/images/panjabi.jpg',
    stock: 40,
    sizes: ['40', '42', '44'],
    colors: ['Black']
  },
  {
    id: 'p3',
    name: 'Slim Fit Denim Jeans',
    category: 'Pants & Trousers',
    price: 2100,
    discount: 0,
    description: 'Stretchable slim fit denim jeans in medium blue wash. Highly durable, comfortable waist line, perfect for daily wear.',
    image: 'https://images.unsplash.com/photo-1542272604-787c3835535d?auto=format&fit=crop&q=80&w=600',
    stock: 30,
    sizes: ['30', '32', '34', '36'],
    colors: ['Blue Wash', 'Dark Indigo']
  },
  {
    id: 'p4',
    name: 'Cotton Casual Summer T-Shirt',
    category: 'T-Shirts',
    price: 650,
    discount: 20,
    description: '100% pure combed cotton round neck T-shirt. Soft, breathable, and pre-shrunk for maximum comfort during hot and humid days.',
    image: 'https://images.unsplash.com/photo-1521572163474-6864f9cf17ab?auto=format&fit=crop&q=80&w=600',
    stock: 60,
    sizes: ['S', 'M', 'L', 'XL'],
    colors: ['Olive Green', 'Maroon', 'Charcoal']
  },
  {
    id: 'p5',
    name: 'Formal Pleated Trousers',
    category: 'Pants & Trousers',
    price: 1950,
    discount: 5,
    description: 'Tailored fit pleated trousers made from premium twill fabric. Excellent drape, suitable for corporate workwear or formal evenings.',
    image: 'https://images.unsplash.com/photo-1594938298603-c8148c4dae35?auto=format&fit=crop&q=80&w=600',
    stock: 15,
    sizes: ['30', '32', '34', '36'],
    colors: ['Charcoal Grey', 'Navy', 'Tan']
  },
  {
    id: 'p6',
    name: 'Kids Graphic Printed T-Shirt',
    category: 'Kids Wear',
    price: 450,
    discount: 0,
    description: 'Playful cartoon and pattern graphic printed tees for kids. Premium soft knit cotton perfect for delicate skin.',
    image: 'https://images.unsplash.com/photo-1519457431-44ccd64a579b?auto=format&fit=crop&q=80&w=600',
    stock: 20,
    sizes: ['2-4Y', '4-6Y', '6-8Y'],
    colors: ['Yellow', 'Red', 'Sky Blue']
  }
];

export const paymentGateways = [
  {
    id: 'cod',
    name: 'Cash On Delivery',
    color: 'bg-emerald-600',
    logo: 'COD',
    instructions: 'Pay in cash when your order is delivered. We will confirm stock and delivery charge on WhatsApp first.',
  },
  {
    id: 'bkash_gateway',
    name: 'bKash (Gateway)',
    color: 'bg-pink-600',
    logo: 'bKash',
    instructions: 'Pay securely with bKash through the SSLCommerz hosted gateway. You will be redirected to complete payment.',
  },
  {
    id: 'nagad_gateway',
    name: 'Nagad (Gateway)',
    color: 'bg-orange-600',
    logo: 'Nagad',
    instructions: 'Pay securely with Nagad through the SSLCommerz hosted gateway. You will be redirected to complete payment.',
  },
  {
    id: 'card_gateway',
    name: 'Card / Online Banking',
    color: 'bg-indigo-600',
    logo: 'Card',
    instructions: 'Pay by card or internet banking through the SSLCommerz hosted gateway. Card details never touch this site.',
  },
  {
    id: 'bkash_manual',
    name: 'Manual bKash (Send Money)',
    color: 'bg-pink-500',
    logo: 'bKash Manual',
    instructions: 'Send Money to bKash 01748460707, then confirm on WhatsApp with your transaction ID. Admin verifies and marks the order Paid.',
  },
  {
    id: 'nagad_manual',
    name: 'Manual Nagad (Send Money)',
    color: 'bg-orange-500',
    logo: 'Nagad Manual',
    instructions: 'Send Money to Nagad 01748460707, then confirm on WhatsApp with your transaction ID. Admin verifies and marks the order Paid.',
  }
];
