// 從實際操作入口選部位、勾選推薦條件並填入下限。
module.exports=async function selectGear(p,ring=false){
 const name=ring?'戒指':'鞋子'
 const inputs=ring?[['pseudo.pseudo_total_chaos_resistance',20],['pseudo.pseudo_number_of_empty_prefix_mods',1]]:
  [['pseudo.pseudo_increased_movement_speed',30],['property.es',170],['pseudo.pseudo_total_elemental_resistance',45]]
 if(!await p.locator('#findSlots').evaluate(el=>el.open))await p.locator('#findSlots summary').click()
 await p.locator('#findShortcuts').getByText(name,{exact:true}).click()
 if(!await p.locator('#findTradeGroup').evaluate(el=>el.open))await p.locator('#findTradeGroup > summary').click()
 await p.locator('#findRarity').selectOption('rare')
 if(!await p.locator('#findSuggested').evaluate(el=>el.open))await p.locator('#findSuggested summary').click()
 for(const [id,value] of inputs){
  await p.locator('#findQuick [data-stat="'+id+'"]').click()
  await p.locator('#findRows [data-stat="'+id+'"] input[type=number]').first().fill(String(value))
 }
}
