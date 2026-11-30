import { config } from "./config";
import { sendToKitchen } from "./orders";

export interface OrderSink {
  name: string;
  submit(orderId: number): ReturnType<typeof sendToKitchen>;
}

export const sqliteOrderSink: OrderSink = {
  name: "sqlite",
  submit: (orderId) => sendToKitchen(orderId),
};

export function getOrderSink(): OrderSink {
  switch (config.orderSink) {
    default:
      return sqliteOrderSink;
  }
}
