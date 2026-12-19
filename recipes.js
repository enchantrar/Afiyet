/* Afiyet recipe catalogue — curated, checked by code rules, reviewed by a human.
   STATUS: draft batch 1 (2026-12-19). Not yet reviewed by a dietitian.

   Fields
   - id        unique slug
   - course    'starter' | 'main' | 'dessert'  (breakfast menus reuse the same 3 slots)
   - meals     which meal types it fits: 'breakfast' | 'lunch' | 'dinner'
   - cuisine   one of the app's cuisine keys, or null for "any / world"
   - diets     'general' and/or medical modes it is SAFE for:
               chemo, hypoglycemia, diabetes, heart, gout, tuberculosis, goiter
   - goiter    if 'goiter' is in diets: which sub-types ('hashimoto', 'iodine')
   - filters   dietary filters it satisfies: Vegetarian, Vegan, Pescetarian, Keto,
               Gluten-free, Lactose-free, Glucose-free  (Coeliac uses Gluten-free)
   - tags      comfort / flavour tags (soup, baked, steamed, herby, mild, sweet, warm…)
   - serves, prep, cook
   - native    dish name in its own language
   - en / tr   { name, desc, ingredients[], steps[], notes? }

   GI (chemo) recipes follow the FORBIDDEN list in index.html strictly: no rice,
   oats or other grains, no root vegetables, no onion/garlic, no dairy, no chicken
   or red meat, no frying, no pepper/cumin/paprika. */
window.AFIYET_RECIPES = [

  /* ---------- GI SENSITIVE (chemo) — starters ---------- */
  {
    id:'gi-zucchini-dill-soup', course:'starter', meals:['lunch','dinner'], cuisine:'Turkish',
    diets:['general','chemo'], filters:['Vegetarian','Vegan','Gluten-free','Lactose-free'],
    tags:['soup','herby','mild','warm'], serves:2, prep:'10 min', cook:'20 min', native:'Dereotlu Kabak Çorbası',
    en:{ name:'Zucchini & Dill Soup', desc:'A silky, gentle soup of slow-cooked zucchini finished with fresh dill and a little olive oil.',
      ingredients:['3 medium zucchini, peeled and diced','1 tbsp olive oil','600 ml water or homemade turkey stock (no onion)','1 small bunch fresh dill, chopped','A pinch of salt'],
      steps:['Warm the olive oil in a pot over low heat and add the zucchini. Stir for 3–4 minutes without browning.','Add the water or stock and simmer for 15 minutes, until the zucchini is very soft.','Blend until completely smooth.','Stir in the dill and salt, and serve warm, not hot.'],
      notes:'Peeling the zucchini makes it easier to digest.' },
    tr:{ name:'Dereotlu Kabak Çorbası', desc:'Ağır ateşte pişmiş kabak, taze dereotu ve biraz zeytinyağıyla hazırlanan yumuşak, hafif bir çorba.',
      ingredients:['3 orta boy kabak, soyulmuş ve doğranmış','1 yemek kaşığı zeytinyağı','600 ml su veya ev yapımı hindi suyu (soğansız)','1 küçük demet taze dereotu, doğranmış','Bir tutam tuz'],
      steps:['Zeytinyağını tencerede kısık ateşte ısıtın, kabakları ekleyin. Kızartmadan 3–4 dakika karıştırın.','Su veya et suyunu ekleyip kabaklar iyice yumuşayana kadar 15 dakika pişirin.','Pürüzsüz olana kadar blenderdan geçirin.','Dereotu ve tuzu ekleyin; sıcak değil, ılık servis edin.'],
      notes:'Kabağın kabuğunu soymak sindirimi kolaylaştırır.' }
  },
  {
    id:'gi-pumpkin-mint-soup', course:'starter', meals:['lunch','dinner'], cuisine:null,
    diets:['general','chemo'], filters:['Vegetarian','Vegan','Gluten-free','Lactose-free'],
    tags:['soup','mild','sweet','warm'], serves:2, prep:'10 min', cook:'25 min', native:'Naneli Balkabağı Çorbası',
    en:{ name:'Pumpkin Soup with Mint', desc:'Naturally sweet pumpkin, simmered soft and blended smooth, with a few fresh mint leaves.',
      ingredients:['400 g pumpkin, peeled and cubed','1 tbsp olive oil','500 ml water','6–8 fresh mint leaves','A pinch of salt'],
      steps:['Put the pumpkin, water and olive oil in a pot and bring to a gentle simmer.','Cook for 20–25 minutes, until the pumpkin falls apart.','Blend until smooth, adding a little water if it is too thick.','Season with salt, tear in the mint and serve warm.'] },
    tr:{ name:'Naneli Balkabağı Çorbası', desc:'Doğal tatlılığıyla balkabağı; yumuşayana kadar pişirilip pürüzsüz hale getirilir, taze naneyle servis edilir.',
      ingredients:['400 g balkabağı, soyulmuş ve küp doğranmış','1 yemek kaşığı zeytinyağı','500 ml su','6–8 yaprak taze nane','Bir tutam tuz'],
      steps:['Balkabağı, su ve zeytinyağını tencereye alıp hafif kaynamaya bırakın.','Balkabağı dağılana kadar 20–25 dakika pişirin.','Pürüzsüz olana kadar blenderdan geçirin; çok koyuysa biraz su ekleyin.','Tuzunu ayarlayın, naneyi koparıp ekleyin ve ılık servis edin.'] }
  },
  {
    id:'gi-asparagus-soft-egg', course:'starter', meals:['breakfast','lunch','dinner'], cuisine:'French',
    diets:['general','chemo'], filters:['Vegetarian','Gluten-free','Lactose-free','Keto'],
    tags:['steamed','mild','light'], serves:2, prep:'5 min', cook:'10 min', native:'Asperges et œuf mollet',
    en:{ name:'Steamed Asparagus with Soft Egg', desc:'Tender steamed asparagus tips with a soft-boiled egg and a drizzle of olive oil, French bistro style.',
      ingredients:['12 asparagus spears, woody ends removed','2 eggs','1 tbsp olive oil','A few parsley leaves, chopped','A pinch of salt'],
      steps:['Steam the asparagus for 6–8 minutes until very tender.','Meanwhile, lower the eggs into simmering water and cook for 7 minutes, then cool briefly and peel.','Lay the asparagus on plates, halve the eggs on top.','Drizzle with olive oil, add parsley and salt.'],
      notes:'Cook the eggs until the white is fully set.' },
    tr:{ name:'Rafadan Yumurtalı Buharda Kuşkonmaz', desc:'Buharda yumuşatılmış kuşkonmaz, rafadan yumurta ve bir dokunuş zeytinyağı; Fransız bistro usulü.',
      ingredients:['12 adet kuşkonmaz, sert uçları kesilmiş','2 yumurta','1 yemek kaşığı zeytinyağı','Birkaç yaprak maydanoz, doğranmış','Bir tutam tuz'],
      steps:['Kuşkonmazları 6–8 dakika buharda iyice yumuşayana kadar pişirin.','Bu sırada yumurtaları hafif kaynayan suya bırakıp 7 dakika haşlayın, kısa süre soğutup soyun.','Kuşkonmazları tabaklara dizin, yumurtaları ikiye bölüp üzerine koyun.','Zeytinyağı gezdirin, maydanoz ve tuz ekleyin.'],
      notes:'Yumurtanın beyazı tamamen pişmiş olmalı.' }
  },

  /* ---------- GI SENSITIVE (chemo) — mains ---------- */
  {
    id:'gi-baked-turkey-kofte', course:'main', meals:['lunch','dinner'], cuisine:'Turkish',
    diets:['general','chemo'], filters:['Gluten-free','Lactose-free','Keto'],
    tags:['baked','herby','mild'], serves:2, prep:'15 min', cook:'25 min', native:'Fırında Hindi Köfte',
    en:{ name:'Baked Turkey Köfte with Zucchini', desc:'Soft turkey-breast köfte with parsley and dill, baked (never fried) alongside zucchini.',
      ingredients:['300 g skinless turkey breast, minced','1 egg','2 tbsp parsley, finely chopped','1 tbsp dill, finely chopped','2 zucchini, peeled and sliced','1 tbsp olive oil','A pinch of salt'],
      steps:['Heat the oven to 180 °C.','Mix the turkey, egg, parsley, dill and salt. Shape into 10 small flat köfte.','Toss the zucchini with the olive oil and spread on a lined tray. Put the köfte on top.','Cover with baking paper and bake for 20 minutes, then uncover for 5 minutes. Serve warm.'],
      notes:'Covering the tray keeps the köfte soft and stops browning.' },
    tr:{ name:'Kabaklı Fırın Hindi Köfte', desc:'Maydanoz ve dereotlu yumuşak hindi göğsü köfte; kızartılmadan, kabakla birlikte fırında pişer.',
      ingredients:['300 g derisiz hindi göğsü, kıyma','1 yumurta','2 yemek kaşığı maydanoz, ince kıyılmış','1 yemek kaşığı dereotu, ince kıyılmış','2 kabak, soyulmuş ve dilimlenmiş','1 yemek kaşığı zeytinyağı','Bir tutam tuz'],
      steps:['Fırını 180 °C\'ye ısıtın.','Hindi, yumurta, maydanoz, dereotu ve tuzu yoğurun. 10 küçük yassı köfte yapın.','Kabakları zeytinyağıyla harmanlayıp yağlı kâğıt serili tepsiye yayın, köfteleri üzerine dizin.','Üzerini yağlı kâğıtla örtüp 20 dakika, sonra açıp 5 dakika pişirin. Ilık servis edin.'],
      notes:'Tepsinin üzerini örtmek köfteleri yumuşak tutar ve kızarmayı önler.' }
  },
  {
    id:'gi-steamed-sea-bass-dill', course:'main', meals:['lunch','dinner'], cuisine:'Mediterranean',
    diets:['general','chemo'], filters:['Pescetarian','Gluten-free','Lactose-free','Keto'],
    tags:['steamed','herby','mild','light'], serves:2, prep:'10 min', cook:'15 min', native:'Levrek Buğulama',
    en:{ name:'Steamed Sea Bass with Dill', desc:'Sea bass fillets gently steamed on a bed of zucchini ribbons with dill and olive oil.',
      ingredients:['2 sea bass fillets, skin removed','1 zucchini, peeled into ribbons','1 small bunch dill','1 tbsp olive oil','A pinch of salt'],
      steps:['Lay the zucchini ribbons in a wide pan and add 4 tbsp water.','Place the fish on top, add salt, olive oil and half of the dill.','Cover and cook on low heat for 12–15 minutes, until the fish flakes easily.','Serve with the rest of the dill on top.'] },
    tr:{ name:'Dereotlu Levrek Buğulama', desc:'Kabak şeritleri üzerinde, dereotu ve zeytinyağıyla hafifçe buğulanmış levrek fileto.',
      ingredients:['2 levrek fileto, derisi alınmış','1 kabak, soyucuyla şerit halinde','1 küçük demet dereotu','1 yemek kaşığı zeytinyağı','Bir tutam tuz'],
      steps:['Kabak şeritlerini geniş bir tavaya serin, 4 yemek kaşığı su ekleyin.','Balıkları üzerine koyun; tuz, zeytinyağı ve dereotunun yarısını ekleyin.','Kapağını kapatıp kısık ateşte, balık kolayca ayrılana kadar 12–15 dakika pişirin.','Kalan dereotuyla servis edin.'] }
  },
  {
    id:'gi-cod-parchment-spinach', course:'main', meals:['lunch','dinner'], cuisine:'French',
    diets:['general','chemo'], filters:['Pescetarian','Gluten-free','Lactose-free','Keto'],
    tags:['baked','mild','light'], serves:2, prep:'10 min', cook:'18 min', native:'Cabillaud en papillote',
    en:{ name:'Cod en Papillote with Spinach', desc:'Cod baked in a paper parcel over wilted spinach, so it steams in its own juices.',
      ingredients:['2 cod fillets','150 g fresh spinach','1 tbsp olive oil','A few parsley leaves','A pinch of salt'],
      steps:['Heat the oven to 190 °C.','Put half the spinach in the middle of each sheet of baking paper and lay the cod on top.','Add olive oil, parsley and salt, then fold the paper into a sealed parcel.','Bake for 15–18 minutes. Open carefully: the steam is hot.'] },
    tr:{ name:'Ispanaklı Kâğıtta Morina', desc:'Ispanak yatağında, kâğıt paket içinde kendi suyuyla buharda pişen morina.',
      ingredients:['2 morina fileto','150 g taze ıspanak','1 yemek kaşığı zeytinyağı','Birkaç yaprak maydanoz','Bir tutam tuz'],
      steps:['Fırını 190 °C\'ye ısıtın.','Her yağlı kâğıdın ortasına ıspanağın yarısını koyup balığı üzerine yerleştirin.','Zeytinyağı, maydanoz ve tuz ekleyip kâğıdı kapalı bir paket halinde katlayın.','15–18 dakika pişirin. Dikkatle açın: buhar sıcaktır.'] }
  },
  {
    id:'gi-baked-zucchini-omelette', course:'main', meals:['breakfast','lunch'], cuisine:'Turkish',
    diets:['general','chemo'], filters:['Vegetarian','Gluten-free','Lactose-free','Keto'],
    tags:['baked','herby','mild'], serves:2, prep:'10 min', cook:'20 min', native:'Fırında Kabaklı Omlet',
    en:{ name:'Baked Zucchini & Herb Omelette', desc:'Eggs baked with grated zucchini, dill and parsley: soft, light and never fried.',
      ingredients:['4 eggs','1 zucchini, peeled and grated, water squeezed out','1 tbsp dill, chopped','1 tbsp parsley, chopped','1 tsp olive oil (for the dish)','A pinch of salt'],
      steps:['Heat the oven to 170 °C and brush a small baking dish with the olive oil.','Whisk the eggs with the salt, then stir in the zucchini and herbs.','Pour into the dish and bake for 18–20 minutes, until just set in the middle.','Rest 2 minutes, slice and serve warm.'] },
    tr:{ name:'Fırında Kabaklı Omlet', desc:'Rendelenmiş kabak, dereotu ve maydanozla fırında pişen yumurta: yumuşak, hafif, kızartmasız.',
      ingredients:['4 yumurta','1 kabak, soyulup rendelenmiş, suyu sıkılmış','1 yemek kaşığı dereotu, doğranmış','1 yemek kaşığı maydanoz, doğranmış','1 tatlı kaşığı zeytinyağı (kap için)','Bir tutam tuz'],
      steps:['Fırını 170 °C\'ye ısıtın, küçük bir fırın kabını zeytinyağıyla yağlayın.','Yumurtaları tuzla çırpın, kabak ve yeşillikleri ekleyin.','Kaba döküp ortası yeni pişene kadar 18–20 dakika pişirin.','2 dakika dinlendirip dilimleyin, ılık servis edin.'] }
  },

  /* ---------- GI SENSITIVE (chemo) — desserts ---------- */
  {
    id:'gi-baked-quince', course:'dessert', meals:['lunch','dinner'], cuisine:'Turkish',
    diets:['general','chemo'], filters:['Vegetarian','Vegan','Gluten-free','Lactose-free','Glucose-free'],
    tags:['baked','sweet','warm'], serves:2, prep:'10 min', cook:'45 min', native:'Şekersiz Fırın Ayva',
    en:{ name:'Baked Quince with Cinnamon', desc:'Quince halves baked slowly until soft and fragrant, with only a touch of cinnamon, no added sugar.',
      ingredients:['1 large quince','150 ml water','1 cinnamon stick'],
      steps:['Heat the oven to 170 °C.','Peel the quince, halve it and remove the core.','Put it cut-side up in a small dish with the water and cinnamon. Cover with foil.','Bake for 40–45 minutes, until a knife slides in easily. Serve warm with the cooking juices.'] },
    tr:{ name:'Tarçınlı Şekersiz Fırın Ayva', desc:'Yumuşayıp kokusu çıkana kadar yavaş pişen ayva; sadece biraz tarçınla, şeker eklenmeden.',
      ingredients:['1 büyük ayva','150 ml su','1 çubuk tarçın'],
      steps:['Fırını 170 °C\'ye ısıtın.','Ayvayı soyup ikiye bölün, çekirdek yatağını çıkarın.','Kesik tarafı yukarıda olacak şekilde küçük bir kaba koyun, su ve tarçını ekleyin. Üzerini folyoyla kapatın.','Bıçak kolayca girene kadar 40–45 dakika pişirin. Pişme suyuyla ılık servis edin.'] }
  },
  {
    id:'gi-poached-pear', course:'dessert', meals:['breakfast','lunch','dinner'], cuisine:'French',
    diets:['general','chemo'], filters:['Vegetarian','Vegan','Gluten-free','Lactose-free','Glucose-free'],
    tags:['sweet','mild','warm'], serves:2, prep:'5 min', cook:'20 min', native:'Poire pochée',
    en:{ name:'Cinnamon Poached Pear', desc:'Peeled pears poached in water with cinnamon until tender. Simple, soft and soothing.',
      ingredients:['2 ripe pears, peeled','500 ml water','1 cinnamon stick'],
      steps:['Bring the water and cinnamon to a simmer.','Add the pears and poach for 15–20 minutes, turning once, until soft.','Let them cool a little in the liquid and serve warm.'] },
    tr:{ name:'Tarçınlı Haşlanmış Armut', desc:'Soyulmuş armut, tarçınlı suda yumuşayana kadar haşlanır. Sade, yumuşak ve rahatlatıcı.',
      ingredients:['2 olgun armut, soyulmuş','500 ml su','1 çubuk tarçın'],
      steps:['Su ve tarçını hafif kaynatın.','Armutları ekleyip bir kez çevirerek 15–20 dakika, yumuşayana kadar pişirin.','Suyunun içinde biraz soğumaya bırakıp ılık servis edin.'] }
  },
  {
    id:'gi-apple-blueberry-compote', course:'dessert', meals:['breakfast','lunch','dinner'], cuisine:null,
    diets:['general','chemo'], filters:['Vegetarian','Vegan','Gluten-free','Lactose-free','Glucose-free'],
    tags:['sweet','warm','soft'], serves:2, prep:'5 min', cook:'12 min', native:'Elmalı Yaban Mersini Kompostosu',
    en:{ name:'Warm Apple & Blueberry Compote', desc:'Green apple cooked soft with blueberries until jammy, with no added sugar.',
      ingredients:['2 green apples, peeled, cored and diced','80 g blueberries','4 tbsp water','A pinch of cinnamon'],
      steps:['Put the apple, water and cinnamon in a small pan over low heat.','Cook for 8 minutes, stirring, until the apple softens.','Add the blueberries and cook 3–4 more minutes until they burst. Serve warm.'] },
    tr:{ name:'Ilık Elmalı Yaban Mersini Kompostosu', desc:'Yeşil elma, yaban mersiniyle reçel kıvamına gelene kadar pişer; şeker eklenmez.',
      ingredients:['2 yeşil elma, soyulmuş, çekirdeği çıkarılmış, doğranmış','80 g yaban mersini','4 yemek kaşığı su','Bir tutam tarçın'],
      steps:['Elma, su ve tarçını küçük bir tencerede kısık ateşe alın.','Karıştırarak elmalar yumuşayana kadar 8 dakika pişirin.','Yaban mersinini ekleyip patlayana kadar 3–4 dakika daha pişirin. Ilık servis edin.'] }
  },
  {
    id:'gi-spinach-soft-eggs', course:'starter', meals:['breakfast'], cuisine:'Turkish',
    diets:['general','chemo'], filters:['Vegetarian','Gluten-free','Lactose-free','Keto'],
    tags:['mild','warm'], serves:2, prep:'5 min', cook:'12 min', native:'Ispanaklı Yumurta',
    en:{ name:'Spinach with Gently Cooked Eggs', desc:'Wilted spinach with eggs cooked on top under a lid, no frying and no spice.',
      ingredients:['200 g fresh spinach, washed and chopped','2 eggs','1 tsp olive oil','3 tbsp water','A pinch of salt'],
      steps:['Put the spinach, water and olive oil in a pan with a lid and wilt over low heat for 4 minutes.','Make two hollows and crack in the eggs.','Cover and cook on low heat for 6–8 minutes, until the whites and yolks are set.','Salt lightly and serve.'] },
    tr:{ name:'Ispanaklı Yumurta', desc:'Kapak altında, ıspanağın üzerinde pişen yumurta; kızartmasız ve baharatsız.',
      ingredients:['200 g taze ıspanak, yıkanmış ve doğranmış','2 yumurta','1 tatlı kaşığı zeytinyağı','3 yemek kaşığı su','Bir tutam tuz'],
      steps:['Ispanak, su ve zeytinyağını kapaklı tavaya alıp kısık ateşte 4 dakika söndürün.','İki çukur açıp yumurtaları kırın.','Kapağı kapatıp kısık ateşte, beyazı ve sarısı pişene kadar 6–8 dakika pişirin.','Hafifçe tuzlayıp servis edin.'] }
  },

  /* ---------- GENERAL — Turkish ---------- */
  {
    id:'tr-mercimek-corbasi', course:'starter', meals:['lunch','dinner'], cuisine:'Turkish',
    diets:['general'], filters:['Vegetarian','Vegan','Gluten-free','Lactose-free'],
    tags:['soup','warm'], serves:4, prep:'10 min', cook:'30 min', native:'Mercimek Çorbası',
    en:{ name:'Red Lentil Soup', desc:'The everyday Turkish classic: red lentils, onion and carrot, blended smooth and finished with lemon.',
      ingredients:['1 cup red lentils, rinsed','1 onion, chopped','1 carrot, chopped','1 potato, chopped','2 tbsp olive oil','1 tbsp tomato paste','1.5 l water','1 tsp cumin','Salt, lemon wedges and chilli flakes to serve'],
      steps:['Soften the onion in the olive oil for 5 minutes, then stir in the tomato paste.','Add the lentils, carrot, potato, cumin and water. Simmer for 25 minutes.','Blend until smooth and season with salt.','Serve with lemon and chilli flakes.'] },
    tr:{ name:'Mercimek Çorbası', desc:'Her sofranın klasiği: kırmızı mercimek, soğan ve havuç; pürüzsüz çekilip limonla servis edilir.',
      ingredients:['1 su bardağı kırmızı mercimek, yıkanmış','1 soğan, doğranmış','1 havuç, doğranmış','1 patates, doğranmış','2 yemek kaşığı zeytinyağı','1 yemek kaşığı domates salçası','1,5 l su','1 tatlı kaşığı kimyon','Servis için tuz, limon ve pul biber'],
      steps:['Soğanı zeytinyağında 5 dakika kavurun, salçayı ekleyip karıştırın.','Mercimek, havuç, patates, kimyon ve suyu ekleyin. 25 dakika pişirin.','Blenderdan geçirip tuzunu ayarlayın.','Limon ve pul biberle servis edin.'] }
  },
  {
    id:'tr-coban-salatasi', course:'starter', meals:['breakfast','lunch','dinner'], cuisine:'Turkish',
    diets:['general'], filters:['Vegetarian','Vegan','Gluten-free','Lactose-free','Keto','Glucose-free'],
    tags:['fresh','light'], serves:2, prep:'10 min', cook:'0 min', native:'Çoban Salatası',
    en:{ name:'Shepherd\'s Salad', desc:'Crisp diced tomato, cucumber, pepper and onion with parsley, olive oil and lemon.',
      ingredients:['2 tomatoes, diced','1 cucumber, diced','1 green pepper, diced','½ small onion, finely chopped','A handful of parsley, chopped','2 tbsp olive oil','Juice of ½ lemon','Salt'],
      steps:['Put all the vegetables and parsley in a bowl.','Dress with olive oil, lemon and salt just before serving.'] },
    tr:{ name:'Çoban Salatası', desc:'Küp doğranmış domates, salatalık, biber ve soğan; maydanoz, zeytinyağı ve limonla.',
      ingredients:['2 domates, küp doğranmış','1 salatalık, küp doğranmış','1 sivri biber, doğranmış','½ küçük soğan, ince doğranmış','Bir avuç maydanoz, kıyılmış','2 yemek kaşığı zeytinyağı','½ limonun suyu','Tuz'],
      steps:['Tüm sebzeleri ve maydanozu bir kaseye alın.','Servisten hemen önce zeytinyağı, limon ve tuzla karıştırın.'] }
  },
  {
    id:'tr-zeytinyagli-fasulye', course:'main', meals:['lunch','dinner'], cuisine:'Turkish',
    diets:['general'], filters:['Vegetarian','Vegan','Gluten-free','Lactose-free'],
    tags:['stew','warm'], serves:4, prep:'15 min', cook:'40 min', native:'Zeytinyağlı Taze Fasulye',
    en:{ name:'Green Beans in Olive Oil', desc:'Flat green beans slow-cooked with tomato and onion in olive oil, served at room temperature.',
      ingredients:['500 g flat green beans, trimmed and halved','1 onion, sliced','2 tomatoes, grated','4 tbsp olive oil','1 tsp sugar','200 ml hot water','Salt'],
      steps:['Soften the onion in the olive oil for 5 minutes.','Add the beans and stir for 3 minutes.','Add the tomatoes, sugar, salt and water. Cover and cook on low heat for 35–40 minutes.','Let it cool in the pot and serve at room temperature.'] },
    tr:{ name:'Zeytinyağlı Taze Fasulye', desc:'Ayşe kadın fasulye domates ve soğanla zeytinyağında ağır ağır pişer, oda sıcaklığında servis edilir.',
      ingredients:['500 g ayşe kadın fasulye, ayıklanıp ikiye bölünmüş','1 soğan, piyazlık','2 domates, rendelenmiş','4 yemek kaşığı zeytinyağı','1 tatlı kaşığı şeker','200 ml sıcak su','Tuz'],
      steps:['Soğanı zeytinyağında 5 dakika öldürün.','Fasulyeleri ekleyip 3 dakika çevirin.','Domates, şeker, tuz ve suyu ekleyin. Kapağı kapalı, kısık ateşte 35–40 dakika pişirin.','Tenceresinde soğumaya bırakıp oda sıcaklığında servis edin.'] }
  },
  {
    id:'tr-izgara-kofte', course:'main', meals:['lunch','dinner'], cuisine:'Turkish',
    diets:['general'], filters:['Lactose-free'],
    tags:['grilled'], serves:4, prep:'20 min', cook:'12 min', native:'Izgara Köfte',
    en:{ name:'Grilled Köfte', desc:'Beef and lamb köfte with onion and spices, grilled and served with sliced onion and parsley.',
      ingredients:['500 g minced beef and lamb','1 onion, grated and squeezed','1 slice stale bread, crumbled','1 tsp cumin','1 tsp black pepper','1 tsp salt','Sliced onion and parsley to serve'],
      steps:['Knead the meat, onion, bread and spices for 5 minutes. Rest in the fridge for 30 minutes.','Shape into small flat köfte.','Grill over high heat for 5–6 minutes per side.','Serve with sliced onion and parsley.'] },
    tr:{ name:'Izgara Köfte', desc:'Soğan ve baharatlı dana-kuzu köfte; ızgarada pişip piyaz soğan ve maydanozla servis edilir.',
      ingredients:['500 g dana-kuzu karışık kıyma','1 soğan, rendelenip suyu sıkılmış','1 dilim bayat ekmek, ufalanmış','1 tatlı kaşığı kimyon','1 tatlı kaşığı karabiber','1 tatlı kaşığı tuz','Servis için piyazlık soğan ve maydanoz'],
      steps:['Kıyma, soğan, ekmek ve baharatları 5 dakika yoğurun. Buzdolabında 30 dakika dinlendirin.','Küçük yassı köfteler yapın.','Yüksek ateşte her yüzünü 5–6 dakika pişirin.','Soğan ve maydanozla servis edin.'] }
  },
  {
    id:'tr-sutlac', course:'dessert', meals:['lunch','dinner'], cuisine:'Turkish',
    diets:['general'], filters:['Vegetarian','Gluten-free'],
    tags:['sweet','creamy'], serves:4, prep:'5 min', cook:'40 min', native:'Sütlaç',
    en:{ name:'Turkish Rice Pudding', desc:'Creamy milk pudding with rice, lightly sweet, dusted with cinnamon.',
      ingredients:['½ cup rice','1 l milk','½ cup sugar','2 tbsp rice flour','Cinnamon to serve'],
      steps:['Cook the rice in 1 cup water until it is absorbed.','Add the milk and simmer for 20 minutes, stirring.','Mix the rice flour with a little cold milk, stir it in with the sugar and cook 5 more minutes.','Pour into bowls, cool and dust with cinnamon.'] },
    tr:{ name:'Sütlaç', desc:'Pirinçli, kremamsı, hafif tatlı süt tatlısı; tarçınla servis edilir.',
      ingredients:['½ su bardağı pirinç','1 l süt','½ su bardağı şeker','2 yemek kaşığı pirinç unu','Servis için tarçın'],
      steps:['Pirinci 1 su bardağı suyla suyunu çekene kadar pişirin.','Sütü ekleyip karıştırarak 20 dakika pişirin.','Pirinç ununu biraz soğuk sütle açın, şekerle birlikte ekleyip 5 dakika daha pişirin.','Kaselere paylaştırın, soğutun ve tarçın serpin.'] }
  },
  {
    id:'tr-firinda-ayva-tatlisi', course:'dessert', meals:['lunch','dinner'], cuisine:'Turkish',
    diets:['general'], filters:['Vegetarian','Gluten-free'],
    tags:['baked','sweet'], serves:4, prep:'10 min', cook:'60 min', native:'Ayva Tatlısı',
    en:{ name:'Quince Dessert with Kaymak', desc:'Quince halves cooked in syrup with cloves until ruby red, served with kaymak.',
      ingredients:['2 quinces, halved and cored','1 cup sugar','1.5 cups water','4 cloves','Kaymak or clotted cream to serve'],
      steps:['Put the quince halves cut-side up in a pan with the seeds, cloves, sugar and water.','Cover and cook on low heat for 50–60 minutes, until deep red and soft.','Cool in the syrup and serve with kaymak.'] },
    tr:{ name:'Ayva Tatlısı', desc:'Karanfilli şerbette yakut rengini alana kadar pişen ayva; kaymakla servis edilir.',
      ingredients:['2 ayva, ikiye bölünmüş, çekirdekleri ayrılmış','1 su bardağı şeker','1,5 su bardağı su','4 karanfil','Servis için kaymak'],
      steps:['Ayvaları kesik tarafı yukarıda, çekirdekleri, karanfil, şeker ve suyla tencereye dizin.','Kapağı kapalı, kısık ateşte koyu kırmızı ve yumuşak olana kadar 50–60 dakika pişirin.','Şerbetinde soğutup kaymakla servis edin.'] }
  }
];
