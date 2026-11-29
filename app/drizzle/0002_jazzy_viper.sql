ALTER TABLE "settings" ADD COLUMN "instagram" text DEFAULT 'https://www.instagram.com/lucidtouch.presson' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "tiktok" text DEFAULT 'https://www.tiktok.com/@lucidtouch.presson' NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "wa_ready_msg" text DEFAULT 'Hola {nombre}! 💅 Tu pedido {pedido} ya está listo ✨

Para coordinar:
• Saldo a abonar: {saldo}
• Transferencia al alias: {alias}
• Entrega: {entrega}

¿Te lo mando o lo retirás? Avisame cómo te queda mejor 🎀' NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "phone" text;