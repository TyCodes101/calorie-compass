import type { MealAssistantState } from '@/lib/ai/mealAssistantSchema';
import type { ParsedFoodItem } from '@/lib/ai/types';
import { findCatalogFoodById, makeEstimatedItem, scaleCatalogFood } from '@/lib/nutrition/catalog';

type ExplicitMeal = { item: ParsedFoodItem; replacesCurrentItem?: boolean };

function normalize(text: string) {
  return text.toLowerCase().replace(/[’']/g, '').replace(/&/g, ' and ')
    .replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
}

function fromCatalog(id: string, quantity?: number): ParsedFoodItem | null {
  const food = findCatalogFoodById(id);
  if (!food) return null;
  const item = scaleCatalogFood(food, quantity ?? food.servingQuantity, food.servingUnit);
  return {
    ...item,
    match_type: item.source_type === 'OFFICIAL_RESTAURANT' ? 'exact_restaurant' : 'exact_branded',
    provider_used: 'local-verified-catalog',
    used_ai_fallback: false,
  };
}

function detail(item: ParsedFoodItem | null, replacesCurrentItem = false): ExplicitMeal | null {
  return item ? { item, replacesCurrentItem } : null;
}

export function resolveExplicitMeal(message: string, state: MealAssistantState): ExplicitMeal | null {
  const text = normalize(message).replace(/^(?:(?:please )?(?:log|add)|(?:i )?(?:had|ate|drank))\s+/, '');
  const draft = state.saved ? [] : state.currentMealItems;
  const current = draft.length === 1 ? draft[0] : undefined;
  const previous = state.saved ? '' : normalize(state.previousUserMessage ?? '');
  const priorFood = normalize(current?.food_name ?? '');
  const priorFamily = previous + ' ' + priorFood;

  if (draft.length <= 1 && /\bcore power\b/.test(priorFamily) && /^(?:no )?(?:the )?elite(?: one| shake| bottle)?$/.test(text)) {
    return detail(fromCatalog('corepower_elite_42g', current?.unit === 'bottle' ? current.quantity : undefined), true);
  }

  if (/^(?:a |one |1 )?quest cookies (?:and )?cream(?: protein)?(?: bar)?$/.test(text)) {
    const isCorrection = Boolean(current && /\b(?:protein|nutrition|quest)\b.*\bbar\b/.test(priorFood)
      && !/^(?:add|also)\b/i.test(message.trim()));
    return detail(fromCatalog('quest_cookies_cream', isCorrection ? current?.quantity : undefined), isCorrection);
  }
  if (/^(?:a |one |1 )?premier protein chocolate(?: protein)? shake$/.test(text)) {
    return detail(fromCatalog('premier_protein_chocolate'));
  }
  if (draft.length <= 1 && /\bpremier protein\b/.test(priorFamily) && /^(?:no )?(?:the )?chocolate(?: one| shake| bottle)?$/.test(text)) {
    return detail(fromCatalog('premier_protein_chocolate', current?.unit === 'bottle' ? current.quantity : undefined), true);
  }

  // The unqualified menu name means breaded nuggets. Grilled is a separate product.
  const chain = '(?:chick ?fil ?a|chik ?fil ?a|cfa)';
  const nuggets = '(?:nugs|nuggets)';
  const dozen = '12(?: ?(?:count|ct|pieces?))?';
  const twelveNuggets = new RegExp(
    '^(?:a |the )?(?:' + chain + ' (?:' + nuggets + ' ' + dozen + '|' + dozen + ' ' + nuggets + ')|'
      + dozen + ' ' + chain + ' ' + nuggets + '|' + dozen + ' ' + nuggets + ' (?:from )?' + chain + ')$',
  );
  if (twelveNuggets.test(text)) return detail(fromCatalog('chickfila_nuggets_12'));

  const mini = text.match(/^(?:(a|one|[1-9][0-9]?) )?(?:mini snickers|snickers minis?)(?: pieces?)?$/);
  if (mini) return detail(fromCatalog('snickers_minis', Number(mini[1]) || 1));

  if (/^(?:a lot|lots|tons|a ton|a whole lot|a big bowl) of popcorn$/.test(text)) {
    return detail(makeEstimatedItem('Popcorn', 8, 'cup', {
      calories: 300, protein: 6, carbs: 37, fat: 15, fiber: 7, sugar: 1, sodium: 100,
    }, 'Estimated for a big bowl, about eight cups. Check the portion and toppings.'));
  }
  if (/^(?:a |one |1 )?(?:breakfast|brekfast) (?:burrito|burito) (?:with |w )?bacon$/.test(text)) {
    return detail(makeEstimatedItem('Breakfast Burrito with Bacon', 1, 'burrito', {
      calories: 480, protein: 22, carbs: 44, fat: 24, fiber: 3, sugar: 3, sodium: 970,
    }, 'Estimated for one bacon breakfast burrito. Check the size and fillings.'));
  }
  return null;
}
