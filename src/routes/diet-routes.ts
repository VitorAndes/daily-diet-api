import { randomUUID } from "node:crypto";
import type { FastifyInstance } from "fastify";
import z from "zod";
import { knex } from "../database";
import { checkSessionIdExists } from "../middlewares/check-session-id-exists";

export async function dietRoutes(app: FastifyInstance) {
  // create user
  app.post("/", async (request, reply) => {
    const createuserBodySchema = z.object({
      name: z.string(),
    });

    const { name } = createuserBodySchema.parse(request.body);

    let sessionId = request.cookies.sessionId;

    if (!sessionId) {
      sessionId = randomUUID();
      reply.cookie("sessionId", sessionId, {
        path: "/",
        maxAge: 1000 * 60 * 60 * 24 * 7, // 7 days
      });
    }

    await knex("users").insert({
      id: randomUUID(),
      name,
      session_id: sessionId,
    });

    return reply.status(201).send();
  });

  // get users
  app.get("/", async () => {
    const users = await knex("users").select("*");

    return users;
  });

  // get user metrics
  app.get(
    "/metrics",
    { preHandler: [checkSessionIdExists] },
    async (request) => {
      const metricsSchema = z.object({
        user: z.string(),
        metrics: z.object({
          total_meals: z.number(),
          total_in_diet: z.number(),
          total_out_of_diet: z.number(),
          best_sequence_in_diet: z.number(),
        }),
      });

      type Metrics = z.infer<typeof metricsSchema>;

      type MetricsData = {
        total_meals: number | null;
        total_in_diet: number | null;
        total_out_of_diet: number | null;
      };

      const [metricsData] = (await knex<MetricsData>("meals")
        .where("user_id", request.user.id)
        .select(
          knex.raw("COUNT(*) as total_meals"),
          knex.raw(
            "SUM(CASE WHEN is_in_diet = true THEN 1 ELSE 0 END) as total_in_diet",
          ),
          knex.raw(
            "SUM(CASE WHEN is_in_diet = false THEN 1 ELSE 0 END) as total_out_of_diet",
          ),
        )) as MetricsData[];

      if (!metricsData) {
        return metricsSchema.parse({
          user: request.user.name,
          metrics: {
            total_meals: 0,
            total_in_diet: 0,
            total_out_of_diet: 0,
            best_sequence_in_diet: 0,
          },
        });
      }

      const meals = await knex("meals")
        .where({ user_id: request.user.id })
        .orderBy("datetime", "asc");

      let bestSequence = 0;
      let currentSequence = 0;

      for (const meal of meals) {
        if (meal.is_in_diet) {
          currentSequence++;
          bestSequence = Math.max(bestSequence, currentSequence);
        } else {
          currentSequence = 0;
        }
      }

      const metrics: Metrics = metricsSchema.parse({
        user: request.user.name,
        metrics: {
          total_meals: metricsData.total_meals,
          total_in_diet: metricsData.total_in_diet,
          total_out_of_diet: metricsData.total_out_of_diet,
          best_sequence_in_diet: bestSequence,
        },
      });

      return metrics;
    },
  );

  // create meal
  app.post(
    "/meal",
    { preHandler: [checkSessionIdExists] },
    async (request, reply) => {
      const createMealBodySchema = z.object({
        name: z.string(),
        description: z.string(),
        datetime: z.iso.datetime(),
        is_in_diet: z.boolean(),
      });

      const { datetime, description, is_in_diet, name } =
        createMealBodySchema.parse(request.body);

      await knex("meals").insert({
        id: randomUUID(),
        name,
        description,
        datetime,
        is_in_diet,
        user_id: request.user.id,
      });

      return reply.status(201).send();
    },
  );

  // edit meal
  app.put(
    "/meals/:id",
    { preHandler: [checkSessionIdExists] },
    async (request, reply) => {
      const updateMealBodySchema = z.object({
        name: z.string(),
        description: z.string(),
        datetime: z.iso.datetime(),
        is_in_diet: z.boolean(),
      });

      const updateMealParamsschema = z.object({
        id: z.uuid(),
      });

      const { name, description, datetime, is_in_diet } =
        updateMealBodySchema.parse(request.body);
      const { id } = updateMealParamsschema.parse(request.params);

      const updatedMeal = await knex("meals")
        .where({ id, user_id: request.user.id })
        .first();

      if (!updatedMeal) {
        return reply.status(404).send({ error: "Meal not found" });
      }
      await knex("meals").where({ id, user_id: request.user.id }).update(
        {
          name,
          description,
          datetime,
          is_in_diet,
        },
        ["name", "description", "datetime", "is_in_diet"],
      );
    },
  );

  // delete meal
  app.delete(
    "/meals/:id",
    { preHandler: [checkSessionIdExists] },
    async (request) => {
      const deleteMealParamsSchema = z.object({
        id: z.uuid(),
      });

      const { id } = deleteMealParamsSchema.parse(request.params);

      await knex("meals").where({ id, user_id: request.user.id }).delete();
    },
  );

  // get one meal
  app.get(
    "/meals/:id",
    { preHandler: [checkSessionIdExists] },
    async (request, reply) => {
      const getMealParamsSchema = z.object({
        id: z.uuid(),
      });

      const { id } = getMealParamsSchema.parse(request.params);

      if (!id) {
        return reply.status(400).send({ error: "id is required" });
      }

      const meal = await knex("meals")
        .where("id", id)
        .where("user_id", request.user.id)
        .first();

      if (!meal) {
        return reply.status(404).send({ error: "meal not found" });
      }

      return { meal };
    },
  );

  // list all meals
  app.get("/meals", { preHandler: [checkSessionIdExists] }, async (request) => {
    const meals = await knex("meals")
      .where("user_id", request.user.id)
      .select("*");

    return { meals };
  });
}
