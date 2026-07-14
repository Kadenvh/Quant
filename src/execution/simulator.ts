import { Order, ExecutionFill, Trade } from '../domain/types';

export interface ExecutionSimulationResult {
  fills: ExecutionFill[];
  executedTrades: Trade[];
  updatedOrders: Order[];
}

export class ExecutionSimulator {
  private commissionPct: number;
  private slippagePct: number;

  constructor(commissionPct: number = 0.001, slippagePct: number = 0.0005) {
    this.commissionPct = commissionPct;
    this.slippagePct = slippagePct;
  }

  // Processes a set of target weight changes or direct orders, generating execution fills and trades
  simulateExecution(
    orders: Order[],
    currentAssetPrices: Record<string, number>,
    timestamp: number,
    date: string
  ): ExecutionSimulationResult {
    const fills: ExecutionFill[] = [];
    const executedTrades: Trade[] = [];
    const updatedOrders: Order[] = [];

    orders.forEach(order => {
      const price = currentAssetPrices[order.assetId];
      if (!price || order.quantity <= 0) {
        // Reject if no pricing or invalid quantity
        updatedOrders.push({
          ...order,
          status: 'REJECTED',
        });
        return;
      }

      // Check limit / stop criteria
      let isFilled = true;
      if (order.type === 'LIMIT' && order.limitPrice !== undefined) {
        if (order.side === 'BUY' && price > order.limitPrice) isFilled = false;
        if (order.side === 'SELL' && price < order.limitPrice) isFilled = false;
      } else if (order.type === 'STOP' && order.stopPrice !== undefined) {
        if (order.side === 'BUY' && price < order.stopPrice) isFilled = false;
        if (order.side === 'SELL' && price > order.stopPrice) isFilled = false;
      }

      if (!isFilled) {
        // Remains pending
        updatedOrders.push({
          ...order,
          status: 'PENDING',
        });
        return;
      }

      // Apply slippage
      const slippageAmount = price * this.slippagePct;
      const fillPrice = order.side === 'BUY' ? price + slippageAmount : price - slippageAmount;

      // Calculate transaction commission
      const tradeValue = order.quantity * fillPrice;
      const commission = tradeValue * this.commissionPct;

      const fill: ExecutionFill = {
        orderId: order.id,
        timestamp,
        price: Number(fillPrice.toFixed(4)),
        quantity: order.quantity,
        slippage: Number((order.quantity * slippageAmount).toFixed(2)),
        commission: Number(commission.toFixed(2)),
      };

      const trade: Trade = {
        id: `EX-${order.id}`,
        assetId: order.assetId,
        timestamp,
        date,
        side: order.side,
        price: Number(fillPrice.toFixed(4)),
        quantity: order.quantity,
        cost: Number(commission.toFixed(2)),
        slippage: Number((order.quantity * slippageAmount).toFixed(2)),
        realizedPnL: 0, // calculated at portfolio tracking level
        remarks: `Simulated execution - Type: ${order.type}`,
      };

      fills.push(fill);
      executedTrades.push(trade);
      updatedOrders.push({
        ...order,
        status: 'FILLED',
      });
    });

    return {
      fills,
      executedTrades,
      updatedOrders,
    };
  }
}
