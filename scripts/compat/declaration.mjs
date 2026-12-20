// Déclaration à la main de la table de compatibilité : seulement ce que la sonde ne peut pas trancher seule. Chaque entrée est vérifiée
// contre la sonde et le code source par `table.mjs` (`npm run compat`, `tests/compat.test.mjs`) : une entrée qui ne correspond plus au
// code fait échouer la génération.
//
// Par identifiant d'effet (`EFFECT_*`) :
//   niveau  « joue », « partiel » ou « ignore » ;
//   sauf    noms des objets du jeu qui portent l'effet sans que l'IA l'y exploite : OBLIGATOIRE et exact quand la sonde voit l'effet
//           exploité sur une partie des objets seulement ;
//   detail  pourquoi (une phrase) : obligatoire pour « partiel », pour un effet exploité sur une partie des objets, et pour un effet
//           « ignore » que le code nomme quand même.
//
// Règle de choix : « joue » si les exceptions ne sont pas de vraies formes de l'effet (cibles alliées seulement, coût nul) ;
// « partiel » si l'effet n'est compté que sous une condition que des objets courants du jeu ne remplissent pas.

export const DECLARATION = {
	1: {
		niveau: "joue", sauf: ["repotting"],
		detail: "Dégâts sur l'ennemi comptés par le livre ; Rempotage n'atteint que les alliés et les invocations : jamais lancé."
	},
	2: {
		niveau: "partiel", sauf: ["explorer_rifle", "inversion"],
		detail: "Compté sur une puce de soin pur (soins, boucliers, vie max seulement) lancée sur moi ou un allié (sur moi : ma case, ou une case voisine dont la zone me couvre sans couvrir d'ennemi, Perfusion × 0,6), sur l'antidote lancé sur moi ou un allié empoisonné, et comme soin rendu à la cible d'une arme de dégâts ; mêlé à un autre effet (Inversion) ou sur une arme sans dégâts : jamais lancé pour soigner."
	},
	11: {
		niveau: "partiel", sauf: ["repotting"],
		detail: "Inversion lancée sur un ennemi seulement si elle l'achève à coup sûr ce tour (vulnérabilité comptée, tirs ponctuels depuis sa case) et que sa case est sûre ; jamais sur un allié, un coffre, une invocation ou une cible fixe (statique, dense) ; Rempotage n'atteint que les alliés et les invocations."
	},
	12: {
		niveau: "partiel", sauf: ["maturation", "teleportation"],
		detail: "Compté sur une puce de soutien (soins, boucliers, vie max seulement) ; ignoré sur le lanceur d'un saut (Téléportation) et à côté d'un boost de puissance (Maturation)."
	},
	17: {
		niveau: "joue",
		detail: "Entrave relue au danger de la phase adverse (PM de la cible réduits, × magie) : sur un objet de dégâts (hache) avec ses tirs ; seule (Ralentissement, Boulet), lancée sur un ennemi quand ce crédit bat un tir."
	},
	18: {
		niveau: "joue",
		detail: "Entrave relue au danger de la phase adverse (PT de la cible réduits, × magie) : sur un objet de dégâts (katana) avec ses tirs ; seule (Tranquillisant, Soporifique, Bazooka au plutonium), lancée sur un ennemi quand ce crédit bat un tir."
	},
	19: {
		niveau: "joue",
		detail: "Entrave relue au danger de la phase adverse (force de la cible réduite, × magie) : sur un objet de dégâts (destructeur) ; seule (Fracture, Gant de boxe lancé sur la case de sa cible), lancée quand ce crédit bat un tir."
	},
	20: {
		niveau: "joue",
		detail: "Renvoi lancé sur moi (Épine, Miroir, Ronce) quand le score le juge utile : crédité au poids de l'attaque, renvoi × agilité × perte attendue de ma case avant mes boucliers, à chaque phase adverse couverte ; jamais lancé sur un allié."
	},
	21: {
		niveau: "partiel",
		detail: "Résistance (× science) lancée sur moi quand la simulation la juge utile ; Écorce (cibles 22) n'atteint qu'une invocation alliée, où elle vaut 0 : jamais lancée."
	},
	22: {
		niveau: "partiel",
		detail: "Sagesse (× science) lancée sur moi quand la simulation la juge utile ; Collier (cibles 22) n'atteint qu'une invocation alliée, où elle vaut 0 : jamais lancé."
	},
	23: { niveau: "partiel", detail: "Lancé seulement quand un poison est posé, crédité du poison évité : sur moi, ou sur un poireau allié empoisonné au poids de mon soin d'allié (notre tourelle : au poids 1 au moins) ; jamais sur une invocation. Lu aussi chez l'ennemi (chance qu'il retire mes poisons)." },
	25: {
		niveau: "joue",
		detail: "Contrecoup du Dopage (cibles alliées, jamais moi) : PV ôtés à l'allié boosté, au lancer puis à chacun de ses 3 tours (× science), retranchés du gain de son boost ; rien s'il peut en mourir."
	},
	26: {
		niveau: "partiel", sauf: ["exasperation"],
		detail: "Vulnérabilité posée comptée pour les coups suivants, du même tour et des tours simulés suivants ; arme sans dégâts (Électriseur mystérieux) : lancée seule, ou avant l'autre arme du tour, quand ce gain bat ses PT (Inversion : seulement pour achever sa cible, voir l'échange) ; Exaspération a un coût nul (objet spécial) : jamais lancée."
	},
	29: { niveau: "ignore", detail: "Lu seulement pour les boucliers d'un ennemi ; sur mon J-Laser, le bouclier volé n'est pas compté (sa vulnérabilité l'est)." },
	30: {
		niveau: "joue",
		detail: "Vie max ôtée (au plus les PV manquants, × science) qui plafonne le soin adverse simulé : avec les dégâts de l'objet ; seule (Altération, Désintégration), lancée sur un ennemi quand ce crédit bat un tir."
	},
	31: {
		niveau: "joue",
		detail: "PM bruts comptés sur moi ; multipliés par les cibles et posés sur le lanceur (Précipitation) : lancés de ma case de départ sur la case visée de plus grand gain (entités ciblées de sa zone, jamais moi), dès une cible ; le score juge."
	},
	32: {
		niveau: "joue",
		detail: "PT bruts comptés sur moi ; multipliés par les cibles et posés sur le lanceur (Convoitise) : lancés de la case de tir sur la case visée de plus grand gain (entités ciblées de sa zone, jamais moi) ; le score juge, et seuls sont construits ceux qui rendent plus que leur coût sur la durée (Convoitise : 2 cibles au moins, borne de coût)."
	},
	39: {
		niveau: "partiel",
		detail: "Magie lancée sur moi (Sorcellerie, Prisme) seulement si un objet que je porte la lit (poison, entrave) : poison et entraves du tour relus à magie boostée ; sans un tel objet, jamais lancée pour elle."
	},
	40: { niveau: "ignore", detail: "Aucun boost de science n'est lancé ; ma science est lue au tour réel seulement." },
	43: {
		niveau: "joue",
		detail: "Covid : poison propagé à la fin du tour de son porteur sur toute entité à 2 cases ou moins ; ma case finale près de sa cible (ou d'un ennemi qui le porte déjà) compte le poison que je recevrais, sauf si je le porte déjà."
	},
	45: {
		niveau: "partiel",
		detail: "Compté sur une puce de soutien lancée sur moi : sur ma case (Mutation) ou sur une case voisine dont la zone me couvre, sans ennemi dedans (Transmutation, × 0,8) ; vie max seule sur un allié : jamais lancée."
	},
	46: { niveau: "ignore", detail: "Attraction lue seulement chez l'ennemi (Grappin adverse) ; mon Grappin, lancé sur la case de sa cible, ne déplace rien et son entrave d'agilité n'est pas relue : jamais lancé contre un ennemi." },
	47: { niveau: "ignore", detail: "Entrave d'agilité : rien n'est relu au score ; aucun objet de dégâts ne la porte, une puce qui ne pose qu'elle (Écrasement) n'est pas lancée." },
	48: {
		niveau: "joue",
		detail: "Entrave de sagesse (× magie) relue au soin, à la vitalité et au vol de vie simulés de sa cible aux phases qu'elle couvre : seule (Lavage de cerveau), lancée sur un ennemi quand ce crédit bat un tir ; rien contre un ennemi qui ne se soigne ni ne vole."
	},
	49: {
		niveau: "joue",
		detail: "Sur moi (Affranchissement) : mes entraves non irréductibles retirées avant ses PT, PT, PM et caractéristiques rendus au tour et aux tours suivants ; sur un allié, seuls ses PT sont comptés."
	},
	51: { niveau: "ignore", detail: "Poussée jamais simulée : le Gant de boxe est lancé sur la case de sa cible, où le moteur ne déplace rien ; il vaut par son entrave de force." },
	52: { niveau: "ignore", detail: "Jamais lancée comme boost ; ma puissance n'est pas lue par le livre, seule celle de l'ennemi l'est (carte de danger)." },
	53: {
		niveau: "partiel",
		detail: "Répulsion jamais simulée : l'arme qui la porte (Lance solaire) est tirée pour ses dégâts, en dernier (2e arme d'un combo, aucune suite après elle) ; la cible repoussée périme le plan, le déplacement final est alors annulé."
	},
	57: { niveau: "joue", detail: "Soin brut du Foudroyeur amélioré (sur son lanceur) : 100 PV par tir crédités comme mon vol de vie, plafonnés à mes PV manquants." },
	58: { niveau: "ignore", detail: "Passif lu seulement chez l'ennemi (soin sur critique) ; sur mon arme, non compté." },
	59: {
		niveau: "partiel", sauf: ["awakening", "desert_saber", "divine_protection", "grail_protection", "hemorrhage", "neutronium"],
		detail: "Amputation du Sabre luisant comptée : la cible ne tire que ses puces à la phase adverse qui suit mon tir ; les autres états posés (invincible, inguérissable, dense, stérile du Sabre du désert) ne sont pas comptés, l'invincibilité n'est lue que chez l'ennemi."
	},
	60: { niveau: "ignore", detail: "Géré par la libération, mais le seul objet qui le porte (Exaspération) a un coût nul : jamais lancé." },
	61: { niveau: "joue", detail: "Vol de vie du fusil quantique : la vie max qu'il ôte à sa cible (× science) me revient, créditée comme mon vol de vie, plafonnée à mes PV manquants." }
}

export const NOTES = [
	"Table lue en appelant le code de l'IA sur chaque arme et puce du jeu, présentée seule à un poireau fictif (niveau 301, science 300).",
	"effets[].id est le champ id d'un effet dans chip/get-all et weapon/get-all (constante EFFECT_*), pas son champ type.",
	"objetsExclus[].id : identifiant que le jeu donne à l'IA, id d'une puce ou item d'une arme (WEAPON_*).",
	"joue : exploité par le choix et le score sur tous les objets qui le portent, sauf ceux de nonExploiteSur.",
	"partiel : exploité seulement sous une condition (detail) ; les objets qui ne la remplissent pas sont dans nonExploiteSur.",
	"ignore : jamais exploité ; un objet qui le porte reste lancé pour ses autres effets, et l'effet s'applique quand même en combat.",
	"passif : effet d'arme appliqué par le moteur tant qu'elle est portée, jamais compté par l'IA.",
	"Un objet exploité n'est lancé que si la situation le permet : PT, portée, ligne de vue, zone, recharge, cibles.",
	"Invocation : le bulbe n'est candidat que si le jeu fournit son modèle (bulbStats, bulbChips), non vérifié en combat."
]
