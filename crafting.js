/**
 * crafting.js
 * Defines crafting recipes and handles crafting logic.
 * Dependencies: none (pure data + logic module)
 */

'use strict';

// ── Item definitions ──────────────────────────────────────────────────────────
const ITEMS = {
  WOOD:          { id:'WOOD',          name:'Wood',           icon:'🪵', stackable:true,  maxStack:64, type:'resource' },
  STONE:         { id:'STONE',         name:'Stone',          icon:'🪨', stackable:true,  maxStack:64, type:'resource' },
  FOOD:          { id:'FOOD',          name:'Food',           icon:'🍎', stackable:true,  maxStack:16, type:'food',     healAmount:20 },
  WOOD_PICKAXE:  { id:'WOOD_PICKAXE',  name:'Wood Pickaxe',   icon:'⛏', stackable:false, maxStack:1,  type:'tool',     miningPower:2, damage:4 },
  STONE_PICKAXE: { id:'STONE_PICKAXE', name:'Stone Pickaxe',  icon:'⛏', stackable:false, maxStack:1,  type:'tool',     miningPower:4, damage:7 },
  CAMPFIRE:      { id:'CAMPFIRE',      name:'Campfire',       icon:'🔥', stackable:true,  maxStack:4,  type:'placeable' },
  WALL:          { id:'WALL',          name:'Wall',           icon:'🧱', stackable:true,  maxStack:32, type:'placeable' },
  SWORD:         { id:'SWORD',         name:'Sword',          icon:'⚔',  stackable:false, maxStack:1,  type:'weapon',   damage:12 },
};

// ── Crafting recipes ──────────────────────────────────────────────────────────
const RECIPES = [
  {
    id:       'WOOD_PICKAXE',
    output:   { itemId:'WOOD_PICKAXE', qty:1 },
    inputs:   [{ itemId:'WOOD', qty:3 }],
    label:    'Wood Pickaxe',
    desc:     '3 Wood → faster mining',
  },
  {
    id:       'STONE_PICKAXE',
    output:   { itemId:'STONE_PICKAXE', qty:1 },
    inputs:   [{ itemId:'WOOD', qty:2 }, { itemId:'STONE', qty:3 }],
    label:    'Stone Pickaxe',
    desc:     '2 Wood + 3 Stone → best mining',
  },
  {
    id:       'CAMPFIRE',
    output:   { itemId:'CAMPFIRE', qty:1 },
    inputs:   [{ itemId:'WOOD', qty:4 }, { itemId:'STONE', qty:2 }],
    label:    'Campfire',
    desc:     '4 Wood + 2 Stone → light & warmth',
  },
  {
    id:       'WALL',
    output:   { itemId:'WALL', qty:2 },
    inputs:   [{ itemId:'STONE', qty:3 }],
    label:    'Wall (x2)',
    desc:     '3 Stone → place to block enemies',
  },
  {
    id:       'SWORD',
    output:   { itemId:'SWORD', qty:1 },
    inputs:   [{ itemId:'WOOD', qty:2 }, { itemId:'STONE', qty:4 }],
    label:    'Sword',
    desc:     '2 Wood + 4 Stone → high damage',
  },
];

// ── CraftingSystem class ──────────────────────────────────────────────────────
class CraftingSystem {
  constructor() {
    this.recipes = RECIPES;
    this.items   = ITEMS;
  }

  /**
   * Returns a recipe by id, or null.
   */
  getRecipe(id) {
    return this.recipes.find(r => r.id === id) || null;
  }

  /**
   * Check whether the player's inventory satisfies a recipe.
   * @param {Inventory} inventory
   * @param {object} recipe
   */
  canCraft(inventory, recipe) {
    for (const input of recipe.inputs) {
      if (inventory.count(input.itemId) < input.qty) return false;
    }
    return true;
  }

  /**
   * Attempt to craft a recipe. Returns the output item definition or null.
   * @param {Inventory} inventory
   * @param {string} recipeId
   */
  craft(inventory, recipeId) {
    const recipe = this.getRecipe(recipeId);
    if (!recipe) return null;
    if (!this.canCraft(inventory, recipe)) return null;

    // Consume inputs
    for (const input of recipe.inputs) {
      inventory.remove(input.itemId, input.qty);
    }

    // Give output
    const itemDef = ITEMS[recipe.output.itemId];
    inventory.add(itemDef, recipe.output.qty);
    return itemDef;
  }
}
