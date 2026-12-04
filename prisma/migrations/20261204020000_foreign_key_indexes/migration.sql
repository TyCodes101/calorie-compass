-- Additive indexes only. Postgres does not index foreign key columns on its own, so every
-- `include: { items: true }` scanned all users' FoodItem rows, and deleting a meal or catalog
-- food scanned the child tables to cascade or null them out.

-- CreateIndex
CREATE INDEX "Meal_userId_createdAt_idx" ON "Meal"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "FoodItem_mealId_idx" ON "FoodItem"("mealId");

-- CreateIndex
CREATE INDEX "FoodItem_catalogFoodId_idx" ON "FoodItem"("catalogFoodId");

-- CreateIndex
CREATE INDEX "ReusableMeal_sourceMealId_idx" ON "ReusableMeal"("sourceMealId");

-- CreateIndex
CREATE INDEX "ReusableMealItem_catalogFoodId_idx" ON "ReusableMealItem"("catalogFoodId");
