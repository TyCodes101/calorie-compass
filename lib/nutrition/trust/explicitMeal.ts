import type { MealAssistantState } from '@/lib/ai/mealAssistantSchema';
import type { ParsedFoodItem } from '@/lib/ai/types';
import { findCatalogFoodById, makeEstimatedItem, scaleCatalogFood } from '@/lib/nutrition/catalog';

type ExplicitMeal = { items: ParsedFoodItem[]; replacesCurrentItem?: boolean };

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
  return item ? { items: [item], replacesCurrentItem } : null;
}

export function resolveExplicitMeal(message: string, state: MealAssistantState): ExplicitMeal | null {
  const text = normalize(message).replace(/^(?:(?:please )?(?:log|add)|(?:i )?(?:had|ate|drank))\s+/, '');
  const draft = state.saved ? [] : state.currentMealItems;
  const current = draft.length === 1 ? draft[0] : undefined;
  const previous = state.saved ? '' : normalize(state.previousUserMessage ?? '');
  const priorFood = normalize(current?.food_name ?? '');
  const priorFamily = previous + ' ' + priorFood;

  const pandaPair = text.match(/^(?:panda(?: express)? )?orange chicken(?: plate)? (?:with|and) (fried rice|chow mein)(?: from panda(?: express)?)?$/);
  if (pandaPair && /\bpanda\b/.test(text)) {
    const chicken = fromCatalog('pandaexpress_orange_chicken');
    const side = fromCatalog(pandaPair[1] === 'fried rice' ? 'pandaexpress_fried_rice' : 'pandaexpress_chow_mein');
    if (chicken && side) return { items: [chicken, side] };
  }
  if (/^(?:pub style )?fish and chips(?: (?:at|from) (?:a|the) pub)?$/.test(text)) {
    const pub = /\bpub\b/.test(text);
    return {
      items: [
        makeEstimatedItem('Battered Fried Fish', 1, 'serving', pub
          ? { calories: 550, protein: 36, carbs: 35, fat: 29, fiber: 1, sugar: 2, sodium: 850 }
          : { calories: 450, protein: 30, carbs: 29, fat: 24, fiber: 1, sugar: 2, sodium: 700 },
        'Estimated for one serving of battered fish.'),
        makeEstimatedItem('Chips (French Fries)', 1, 'serving', pub
          ? { calories: 450, protein: 5, carbs: 60, fat: 20, fiber: 5, sugar: 1, sodium: 450 }
          : { calories: 350, protein: 4, carbs: 46, fat: 16, fiber: 4, sugar: 1, sodium: 350 },
        'Estimated for one serving of chips.'),
      ],
    };
  }
  const pastaServing = text.match(/^(?:about )?(one|two|[1-4]) cups? (?:of pasta )?with meat sauce$/);
  if (pastaServing && draft.length <= 1 && /^(?:pasta|spaghetti)$/.test(previous)) {
    const quantity = pastaServing[1] === 'one' ? 1 : pastaServing[1] === 'two' ? 2 : Number(pastaServing[1]);
    return detail(makeEstimatedItem('Pasta with Meat Sauce', quantity, 'cup', {
      calories: 300 * quantity, protein: 15 * quantity, carbs: 35 * quantity, fat: 11 * quantity,
      fiber: 3 * quantity, sugar: 5 * quantity, sodium: 450 * quantity,
    }, 'Estimated for the amount of pasta and meat sauce you specified.'), true);
  }

  if (draft.length <= 1 && /\bcore power\b/.test(previous) && /^(?:no )?(?:the )?elite(?: one| shake| bottle)?$/.test(text)) {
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
  const sandwichAndFries = new RegExp('^' + chain
    + ' (?:chicken )?sandwh?ich (?:and|with) (?:medium )?waffle (?:potato )?fries$');
  if (sandwichAndFries.test(text)) {
    const sandwich = fromCatalog('chickfila_sandwich');
    const fries = fromCatalog('chickfila_waffle_fries');
    if (sandwich && fries) return { items: [sandwich, fries] };
  }
  const nuggets = '(?:nugs|nuggets)';
  const dozen = '12(?: ?(?:count|ct|pieces?))?';
  const twelveNuggets = new RegExp(
    '^(?:a |the )?(?:' + chain + ' (?:' + nuggets + ' ' + dozen + '|' + dozen + ' ' + nuggets + ')|'
      + dozen + ' ' + chain + ' ' + nuggets + '|' + dozen + ' ' + nuggets + ' (?:from )?' + chain + ')$',
  );
  if (twelveNuggets.test(text)) return detail(fromCatalog('chickfila_nuggets_12'));

  const mini = text.match(/^(?:(a|one|[1-9][0-9]?) )?(?:mini snickers|snickers minis?)(?: pieces?)?$/);
  if (mini) {
    const item = fromCatalog('snickers_minis', Number(mini[1]) || 1);
    if (item) return detail(makeEstimatedItem(
      item.food_name, item.quantity, item.unit ?? 'piece', item,
      'Estimated using the typical nutrition for a Snickers Minis piece.',
    ));
  }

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
