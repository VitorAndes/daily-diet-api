// biome-ignore lint/correctness/noUnusedImports: needed for type augmentation
import type { Knex } from "knex";

declare module "knex/types/tables" {
  export interface Tables {
    users: {
      id: string;
      name: string;
      created_at: string;
      session_id: string;
    };

    meals: {
      id: string;
      name: string;
      description: string;
      datetime: string;
      is_in_diet: boolean;
      user_id: string;
      created_at: string;
    };
  }
}
