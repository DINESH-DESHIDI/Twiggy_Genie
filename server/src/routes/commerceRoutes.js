import { Router } from "express";
import { z } from "zod";
import { requireAuth } from "../middleware/auth.js";
import { validateBody } from "../middleware/validate.js";
import { searchRestaurants, getMenu } from "../services/restaurantService.js";
import { viewCart, addToCart, updateCartItemQty, clearCart } from "../services/cartService.js";
import { previewOrder } from "../services/confirmationService.js";
import { placeOrder, trackOrder, listOrders, cancelOrder } from "../services/orderService.js";

const router = Router();

// All commerce endpoints require auth so diet/allergens/isolation are always enforced
router.use(requireAuth);

router.get("/restaurants", async (req, res, next) => {
  try {
    const data = await searchRestaurants({
      user: req.user,
      city: req.query.city,
      cuisine: req.query.cuisine,
      query: req.query.query,
      open_only: req.query.open_only !== "false",
      min_rating: req.query.min_rating ? Number(req.query.min_rating) : undefined,
      max_price: req.query.max_price ? Number(req.query.max_price) : undefined,
      diet: req.query.diet,
      max_eta_minutes: req.query.max_eta_minutes ? Number(req.query.max_eta_minutes) : undefined,
      limit: req.query.limit ? Number(req.query.limit) : 12,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get("/restaurants/:id/menu", async (req, res, next) => {
  try {
    const data = await getMenu({
      user: req.user,
      restaurant_id: req.params.id,
      include_ineligible: req.query.include_ineligible === "true",
      max_price: req.query.max_price ? Number(req.query.max_price) : undefined,
      min_spice: req.query.min_spice ? Number(req.query.min_spice) : undefined,
      max_spice: req.query.max_spice ? Number(req.query.max_spice) : undefined,
      query: req.query.query,
    });
    res.json(data);
  } catch (err) {
    next(err);
  }
});

router.get("/cart", async (req, res, next) => {
  try {
    res.json(await viewCart({ user: req.user }));
  } catch (err) {
    next(err);
  }
});

router.post(
  "/cart/items",
  validateBody(
    z.object({
      dish_id: z.string().min(1),
      quantity: z.number().int().min(1).max(50).optional().default(1),
      replace_restaurant: z.boolean().optional().default(false),
    })
  ),
  async (req, res, next) => {
    try {
      res.json(await addToCart({ user: req.user, ...req.body, requestId: req.requestId }));
    } catch (err) {
      next(err);
    }
  }
);

router.patch(
  "/cart/items/:dishId",
  validateBody(z.object({ quantity: z.number().int().min(0).max(50) })),
  async (req, res, next) => {
    try {
      res.json(await updateCartItemQty({ user: req.user, dish_id: req.params.dishId, quantity: req.body.quantity }));
    } catch (err) {
      next(err);
    }
  }
);

router.delete("/cart", async (req, res, next) => {
  try {
    res.json(await clearCart({ user: req.user }));
  } catch (err) {
    next(err);
  }
});

router.post(
  "/orders/preview",
  validateBody(
    z.object({
      delivery_address: z.string().optional(),
      high_value_approved: z.boolean().optional().default(false),
    })
  ),
  async (req, res, next) => {
    try {
      res.json(await previewOrder({ user: req.user, ...req.body, requestId: req.requestId }));
    } catch (err) {
      next(err);
    }
  }
);

router.post(
  "/orders",
  validateBody(
    z.object({
      confirmation_id: z.string().min(1),
      idempotency_key: z.string().optional(),
    })
  ),
  async (req, res, next) => {
    try {
      const idempKey = req.body.idempotency_key || req.headers["idempotency-key"] || null;
      const order = await placeOrder({
        user: req.user,
        confirmation_id: req.body.confirmation_id,
        idempotency_key: idempKey ? String(idempKey) : null,
        requestId: req.requestId,
      });
      res.status(201).json(order);
    } catch (err) {
      next(err);
    }
  }
);

router.get("/orders", async (req, res, next) => {
  try {
    res.json({ orders: await listOrders({ user: req.user }) });
  } catch (err) {
    next(err);
  }
});

router.get("/orders/:orderId", async (req, res, next) => {
  try {
    res.json(await trackOrder({ user: req.user, order_id: req.params.orderId }));
  } catch (err) {
    next(err);
  }
});

router.post(
  "/orders/:orderId/cancel",
  validateBody(z.object({ reason: z.string().max(200).optional() })),
  async (req, res, next) => {
    try {
      res.json(
        await cancelOrder({
          user: req.user,
          order_id: req.params.orderId,
          reason: req.body.reason,
          requestId: req.requestId,
        })
      );
    } catch (err) {
      next(err);
    }
  }
);

export default router;
