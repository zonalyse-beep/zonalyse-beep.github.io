# -*- coding: utf-8 -*-
"""Catalogue des métiers analysés par Zonalyse.

Chaque métier est relié à un ou plusieurs types d'équipements de la Base
permanente des équipements (BPE 2025, Insee). Les rayons de chalandise sont
des hypothèses de travail par grand type de territoire (grille communale de
densité à 7 niveaux de l'Insee) :
  - classe 0 : grands centres urbains (densité 1)
  - classe 1 : centres urbains intermédiaires, ceintures urbaines, petites villes (2, 3, 4)
  - classe 2 : bourgs ruraux et rural dispersé (5, 6, 7)

Bases de demande (dénominateur des ratios) :
  pop   : ensemble des habitants
  p0_3  : enfants de 0 à 3 ans
  p0_17 : enfants et adolescents de 0 à 17 ans
  p65   : habitants de 65 ans ou plus
  log   : logements (résidences principales)
"""

# Rayons autorisés (km). Les calculs de population au carreau sont faits
# pour chacun de ces rayons.
RADII_MENU = [0.8, 1.5, 3, 5, 8, 12, 20, 30]

BASES = {
    "pop": {"label": "habitants", "label1": "habitant"},
    "p0_3": {"label": "enfants de 0 à 3 ans", "label1": "enfant de 0 à 3 ans"},
    "p0_17": {"label": "jeunes de 0 à 17 ans", "label1": "jeune de 0 à 17 ans"},
    "p65": {"label": "habitants de 65 ans ou plus", "label1": "habitant de 65 ans ou plus"},
    "log": {"label": "logements", "label1": "logement"},
}

CATEGORIES = {
    "alim": "Alimentation",
    "resto": "Restauration",
    "services": "Services aux particuliers",
    "commerce": "Commerce non alimentaire",
    "sante": "Santé",
    "enfance": "Petite enfance",
    "batiment": "Artisans du bâtiment",
}

# Types d'équipements qui ne sont pas des métiers du catalogue mais servent
# de concurrence indirecte ou de complément.
AUX = {
    "B103": "grandes surfaces de bricolage",
    "B104": "hypermarchés et grands magasins",
    "B105": "supermarchés",
    "D269": "psychiatres",
    "D270": "ophtalmologues",
    "D271": "médecins ORL",
    "D276": "gynécologues",
    "D402": "services de soins infirmiers à domicile pour personnes âgées",
    "D502": "crèches et autres établissements d'accueil du jeune enfant",
    "D504": "relais petite enfance (assistantes maternelles)",
}

NOTE_SANTE = ("Avant toute installation, consultez le zonage de l'ARS pour votre profession : "
              "il conditionne les aides à l'installation et, pour certaines professions, "
              "le conventionnement dans les zones les mieux dotées.")
NOTE_BAT = ("La plupart de ces artisans exercent sans vitrine : la concurrence réelle dépend "
            "surtout de la zone d'intervention et des chantiers en cours. Qualification "
            "professionnelle et assurance décennale sont obligatoires pour la plupart des travaux.")

# r = rayons en km [classe 0, classe 1, classe 2]
# ind = concurrence indirecte (identifiants de métiers ou codes AUX)
# cpl = activités complémentaires (prescripteurs, flux)
TRADES = [
    # ---------------- Alimentation ----------------
    dict(id="boulangerie", nom="Boulangerie-pâtisserie", un="une boulangerie", sg="boulangerie",
         pl="boulangeries", cat="alim", codes=["B207"], base="pop", r=[0.8, 3, 8],
         ind=["B105", "B104", "superette"],
         note="L'appellation « boulangerie » est réservée par la loi aux professionnels qui pétrissent, façonnent et cuisent le pain sur place.",
         kw="pain pâtisserie viennoiserie"),
    dict(id="boucherie", nom="Boucherie-charcuterie", un="une boucherie", sg="boucherie",
         pl="boucheries", cat="alim", codes=["B204"], base="pop", r=[1.5, 5, 12],
         ind=["B105", "B104"], kw="charcuterie traiteur viande"),
    dict(id="poissonnerie", nom="Poissonnerie", un="une poissonnerie", sg="poissonnerie",
         pl="poissonneries", cat="alim", codes=["B206"], base="pop", r=[3, 8, 20],
         ind=["B105", "B104"], kw="poisson fruits de mer marée"),
    dict(id="primeur", nom="Primeur (fruits et légumes)", un="un primeur", sg="primeur",
         pl="primeurs", cat="alim", codes=["B208"], base="pop", r=[1.5, 5, 12],
         ind=["B105", "B104", "superette", "epicerie"], kw="fruits légumes"),
    dict(id="caviste", nom="Caviste (commerce de boissons)", un="une cave à vins", sg="caviste",
         pl="cavistes", cat="alim", codes=["B209"], base="pop", r=[1.5, 5, 12],
         ind=["B105", "B104"], kw="vin cave bière spiritueux"),
    dict(id="epicerie", nom="Épicerie", un="une épicerie", sg="épicerie",
         pl="épiceries", cat="alim", codes=["B202"], base="pop", r=[0.8, 3, 8],
         ind=["superette", "B105"], kw="épicerie fine vrac proximité"),
    dict(id="superette", nom="Supérette", un="une supérette", sg="supérette",
         pl="supérettes", cat="alim", codes=["B201"], base="pop", r=[0.8, 3, 8],
         ind=["epicerie", "B105", "B104"], kw="alimentation générale proximité"),
    dict(id="alimentation-specialisee", nom="Commerce alimentaire spécialisé (fromagerie, bio, épicerie fine…)",
         un="un commerce alimentaire spécialisé", sg="commerce alimentaire spécialisé",
         pl="commerces alimentaires spécialisés", cat="alim", codes=["B210"], base="pop", r=[1.5, 5, 12],
         ind=["B105", "B104"], kw="fromagerie bio crèmerie chocolatier épicerie fine"),
    # ---------------- Restauration ----------------
    dict(id="restaurant", nom="Restaurant (restauration traditionnelle)", un="un restaurant", sg="restaurant",
         pl="restaurants", cat="resto", codes=["A504"], resto="5610A", base="pop", r=[1.5, 5, 12],
         ind=["restauration-rapide"],
         note="La vente d'alcool nécessite une licence adaptée et un permis d'exploitation.",
         kw="brasserie bistrot restauration"),
    dict(id="restauration-rapide", nom="Restauration rapide", un="un établissement de restauration rapide",
         sg="établissement de restauration rapide", pl="établissements de restauration rapide",
         cat="resto", codes=["A504"], resto="5610C", base="pop", r=[0.8, 3, 8],
         ind=["restaurant", "boulangerie"], kw="snack fast-food pizza kebab burger sandwich food"),
    # ---------------- Services ----------------
    dict(id="coiffure", nom="Salon de coiffure", un="un salon de coiffure", sg="salon de coiffure",
         pl="salons de coiffure", cat="services", codes=["A501"], base="pop", r=[0.8, 3, 8],
         ind=["institut-beaute"],
         note="L'exploitation d'un salon suppose qu'une personne qualifiée (CAP/BP de coiffure ou équivalent) contrôle effectivement l'activité.",
         kw="coiffeur barbier barber"),
    dict(id="institut-beaute", nom="Institut de beauté, onglerie", un="un institut de beauté", sg="institut de beauté",
         pl="instituts de beauté et ongleries", cat="services", codes=["A507"], base="pop", r=[1.5, 5, 12],
         ind=["parfumerie", "coiffure"], kw="esthétique esthéticienne onglerie ongles spa"),
    dict(id="pressing-laverie", nom="Pressing, laverie automatique", un="un pressing ou une laverie", sg="pressing ou laverie",
         pl="pressings et laveries", cat="services", codes=["A506"], base="pop", r=[1.5, 5, 12],
         kw="laverie automatique blanchisserie"),
    dict(id="auto-ecole", nom="Auto-école", un="une auto-école", sg="auto-école", pl="auto-écoles",
         cat="services", codes=["A304"], base="pop", r=[1.5, 5, 12],
         note="L'exploitation d'un établissement d'enseignement de la conduite est soumise à un agrément préfectoral.",
         kw="école de conduite permis"),
    dict(id="agence-immobiliere", nom="Agence immobilière", un="une agence immobilière", sg="agence immobilière",
         pl="agences immobilières", cat="services", codes=["A505"], base="pop", r=[1.5, 5, 12],
         note="Carte professionnelle obligatoire. Le décompte inclut des établissements sans vitrine (mandataires, gestion).",
         kw="immobilier transaction gestion locative"),
    dict(id="garage", nom="Garage (réparation automobile)", un="un garage", sg="garage", pl="garages",
         cat="services", codes=["A301"], base="pop", r=[3, 5, 12],
         kw="mécanique carrosserie réparation automobile"),
    dict(id="controle-technique", nom="Centre de contrôle technique", un="un centre de contrôle technique",
         sg="centre de contrôle technique", pl="centres de contrôle technique", cat="services",
         codes=["A302"], base="pop", r=[3, 8, 20],
         note="Activité soumise à agrément préfectoral (centre et contrôleurs).", kw="contrôle technique automobile"),
    dict(id="veterinaire", nom="Cabinet vétérinaire", un="un cabinet vétérinaire", sg="cabinet vétérinaire",
         pl="cabinets vétérinaires", cat="services", codes=["A502"], base="pop", r=[3, 8, 20],
         note="Inscription au tableau de l'Ordre des vétérinaires obligatoire.", kw="vétérinaire clinique animaux"),
    dict(id="pompes-funebres", nom="Pompes funèbres", un="une agence de pompes funèbres", sg="agence de pompes funèbres",
         pl="agences de pompes funèbres", cat="services", codes=["A205"], base="p65", r=[5, 12, 20],
         note="Activité soumise à habilitation préfectorale.", kw="funéraire obsèques"),
    dict(id="agence-voyage", nom="Agence de voyages", un="une agence de voyages", sg="agence de voyages",
         pl="agences de voyages", cat="services", codes=["G101"], base="pop", r=[3, 8, 20],
         note="Immatriculation au registre des opérateurs de voyages (Atout France) obligatoire.", kw="voyage tourisme"),
    dict(id="salle-de-sport", nom="Salle de sport, remise en forme", un="une salle de sport", sg="salle de remise en forme",
         pl="salles de remise en forme", cat="services", codes=["F120"], base="pop", r=[1.5, 5, 12],
         kw="fitness musculation crossfit gym"),
    # ---------------- Petite enfance ----------------
    dict(id="micro-creche", nom="Micro-crèche", un="une micro-crèche", sg="micro-crèche", pl="micro-crèches",
         cat="enfance", codes=["D509"], base="p0_3", r=[1.5, 5, 12], ind=["D502", "D504"],
         note="Ouverture soumise à autorisation du président du conseil départemental, après avis de la PMI.",
         kw="crèche garde d'enfants petite enfance"),
    # ---------------- Commerce non alimentaire ----------------
    dict(id="fleuriste", nom="Fleuriste, jardinerie, animalerie", un="une boutique de fleurs ou une jardinerie",
         sg="fleuriste, jardinerie ou animalerie", pl="fleuristes, jardineries et animaleries", cat="commerce",
         codes=["B312"], base="pop", r=[1.5, 5, 12],
         note="La catégorie Insee regroupe fleuristes, jardineries et animaleries.", kw="fleurs plantes jardinerie animalerie"),
    dict(id="opticien", nom="Opticien", un="un magasin d'optique", sg="magasin d'optique", pl="magasins d'optique",
         cat="commerce", codes=["B313"], base="pop", r=[1.5, 5, 12], cpl=["D270", "orthoptiste"],
         note="L'exercice de la profession d'opticien-lunetier requiert le diplôme correspondant.", kw="lunettes optique lunetier"),
    dict(id="vetements", nom="Magasin de vêtements", un="un magasin de vêtements", sg="magasin de vêtements",
         pl="magasins de vêtements", cat="commerce", codes=["B302"], base="pop", r=[1.5, 8, 20],
         ind=["B104", "occasion"], kw="prêt-à-porter mode boutique habillement"),
    dict(id="chaussures", nom="Magasin de chaussures", un="un magasin de chaussures", sg="magasin de chaussures",
         pl="magasins de chaussures", cat="commerce", codes=["B304"], base="pop", r=[3, 8, 20],
         ind=["vetements", "B104"], kw="chaussure"),
    dict(id="parfumerie", nom="Parfumerie, cosmétique", un="une parfumerie", sg="parfumerie", pl="parfumeries",
         cat="commerce", codes=["B310"], base="pop", r=[3, 8, 20], ind=["institut-beaute", "B104"],
         kw="cosmétiques beauté parfum"),
    dict(id="bijouterie", nom="Horlogerie-bijouterie", un="une bijouterie", sg="bijouterie", pl="bijouteries",
         cat="commerce", codes=["B311"], base="pop", r=[3, 8, 20], kw="bijoux montres horlogerie"),
    dict(id="librairie", nom="Librairie", un="une librairie", sg="librairie", pl="librairies", cat="commerce",
         codes=["B324"], base="pop", r=[3, 8, 20], ind=["presse-papeterie", "B104"], kw="livres BD"),
    dict(id="presse-papeterie", nom="Presse, papeterie", un="une maison de la presse", sg="presse-papeterie",
         pl="commerces de presse et papeterie", cat="commerce", codes=["B325"], base="pop", r=[1.5, 5, 12],
         ind=["librairie"], kw="journaux tabac presse papeterie fournitures"),
    dict(id="jouets", nom="Magasin de jeux et jouets", un="un magasin de jouets", sg="magasin de jouets",
         pl="magasins de jouets", cat="commerce", codes=["B318"], base="p0_17", r=[3, 12, 20], ind=["B104"],
         kw="jouets jeux de société"),
    dict(id="sport", nom="Magasin d'articles de sport", un="un magasin de sport", sg="magasin de sport",
         pl="magasins de sport", cat="commerce", codes=["B307"], base="pop", r=[3, 12, 20], ind=["B104"],
         kw="sport vélo cycles loisirs"),
    dict(id="meubles", nom="Magasin de meubles", un="un magasin de meubles", sg="magasin de meubles",
         pl="magasins de meubles", cat="commerce", codes=["B306"], base="log", r=[5, 12, 30],
         ind=["equipement-foyer", "B103"], kw="mobilier literie ameublement"),
    dict(id="equipement-foyer", nom="Équipement du foyer, décoration", un="une boutique de décoration",
         sg="magasin d'équipement du foyer", pl="magasins d'équipement du foyer", cat="commerce",
         codes=["B303"], base="log", r=[3, 12, 20], ind=["meubles", "B104"], kw="décoration arts de la table linge de maison"),
    dict(id="quincaillerie", nom="Droguerie, quincaillerie, bricolage", un="une quincaillerie", sg="quincaillerie",
         pl="drogueries et quincailleries", cat="commerce", codes=["B309"], base="log", r=[3, 8, 20], ind=["B103"],
         kw="bricolage droguerie outillage"),
    dict(id="electromenager-informatique", nom="Électroménager, audio-vidéo, informatique",
         un="un magasin d'électroménager ou d'informatique", sg="magasin d'électroménager ou d'informatique",
         pl="magasins d'électroménager et d'informatique", cat="commerce", codes=["B321"], base="pop",
         r=[3, 12, 20], ind=["B104", "telephonie"], kw="électroménager informatique hi-fi réparation"),
    dict(id="telephonie", nom="Téléphonie", un="une boutique de téléphonie", sg="boutique de téléphonie",
         pl="boutiques de téléphonie", cat="commerce", codes=["B322"], base="pop", r=[3, 8, 20],
         ind=["electromenager-informatique"], kw="téléphone mobile réparation smartphone"),
    dict(id="occasion", nom="Dépôt-vente, biens d'occasion", un="un dépôt-vente", sg="commerce de biens d'occasion",
         pl="commerces de biens d'occasion", cat="commerce", codes=["B323"], base="pop", r=[3, 8, 20],
         kw="seconde main friperie brocante dépôt-vente"),
    dict(id="mercerie", nom="Mercerie, tissus", un="une mercerie", sg="mercerie", pl="merceries et commerces de tissus",
         cat="commerce", codes=["B317"], base="pop", r=[3, 12, 20], kw="tissus couture laine"),
    dict(id="maroquinerie", nom="Maroquinerie, articles de voyage", un="une maroquinerie", sg="maroquinerie",
         pl="maroquineries", cat="commerce", codes=["B319"], base="pop", r=[3, 12, 20], kw="sacs bagages cuir"),
    dict(id="materiel-medical", nom="Matériel médical et orthopédique", un="un magasin de matériel médical",
         sg="magasin de matériel médical", pl="magasins de matériel médical", cat="commerce", codes=["B315"],
         base="p65", r=[3, 8, 20], ind=["pharmacie"], kw="orthopédie médical maintien à domicile"),
    # ---------------- Santé ----------------
    dict(id="medecin-generaliste", nom="Médecin généraliste", un="un cabinet de médecine générale",
         sg="médecin généraliste", pl="médecins généralistes", cat="sante", codes=["D265"], base="pop",
         r=[1.5, 5, 12], note=NOTE_SANTE, kw="médecin traitant généraliste"),
    dict(id="dentiste", nom="Chirurgien-dentiste", un="un cabinet dentaire", sg="chirurgien-dentiste",
         pl="chirurgiens-dentistes", cat="sante", codes=["D277"], base="pop", r=[1.5, 5, 12], note=NOTE_SANTE,
         kw="dentaire dentiste"),
    dict(id="kinesitherapeute", nom="Masseur-kinésithérapeute", un="un cabinet de kinésithérapie",
         sg="masseur-kinésithérapeute", pl="masseurs-kinésithérapeutes", cat="sante", codes=["D279"],
         base="pop", r=[1.5, 5, 12], note=NOTE_SANTE, kw="kiné kinésithérapie"),
    dict(id="infirmier", nom="Infirmier libéral", un="un cabinet infirmier", sg="infirmier", pl="infirmiers",
         cat="sante", codes=["D281"], base="pop", r=[1.5, 5, 12], ind=["D402"], note=NOTE_SANTE,
         kw="infirmière soins à domicile IDEL"),
    dict(id="orthophoniste", nom="Orthophoniste", un="un cabinet d'orthophonie", sg="orthophoniste",
         pl="orthophonistes", cat="sante", codes=["D282"], base="p0_17", r=[3, 8, 20], note=NOTE_SANTE,
         kw="orthophonie langage"),
    dict(id="psychologue", nom="Psychologue", un="un cabinet de psychologue", sg="psychologue", pl="psychologues",
         cat="sante", codes=["D250"], base="pop", r=[1.5, 5, 12], ind=["D269"], kw="psychothérapie psy"),
    dict(id="dieteticien", nom="Diététicien", un="un cabinet de diététique", sg="diététicien", pl="diététiciens",
         cat="sante", codes=["D249"], base="pop", r=[3, 8, 20], kw="nutrition diététique"),
    dict(id="podologue", nom="Pédicure-podologue", un="un cabinet de podologie", sg="pédicure-podologue",
         pl="pédicures-podologues", cat="sante", codes=["D280"], base="pop", r=[3, 8, 20], note=NOTE_SANTE,
         kw="podologie pédicure"),
    dict(id="sage-femme", nom="Sage-femme", un="un cabinet de sage-femme", sg="sage-femme", pl="sages-femmes",
         cat="sante", codes=["D278"], base="pop", r=[3, 8, 20], ind=["D276"], note=NOTE_SANTE,
         kw="maïeutique grossesse"),
    dict(id="audioprothesiste", nom="Audioprothésiste", un="un centre d'audioprothèse", sg="audioprothésiste",
         pl="audioprothésistes", cat="sante", codes=["D246"], base="p65", r=[3, 12, 20], ind=["opticien"],
         cpl=["D271"], note="L'exercice requiert le diplôme d'État d'audioprothésiste.", kw="audition appareil auditif"),
    dict(id="orthoptiste", nom="Orthoptiste", un="un cabinet d'orthoptie", sg="orthoptiste", pl="orthoptistes",
         cat="sante", codes=["D283"], base="pop", r=[3, 12, 20], cpl=["D270"], note=NOTE_SANTE, kw="orthoptie vision"),
    dict(id="psychomotricien", nom="Psychomotricien", un="un cabinet de psychomotricité", sg="psychomotricien",
         pl="psychomotriciens", cat="sante", codes=["D248"], base="p0_17", r=[3, 12, 20], kw="psychomotricité"),
    dict(id="ergotherapeute", nom="Ergothérapeute", un="un cabinet d'ergothérapie", sg="ergothérapeute",
         pl="ergothérapeutes", cat="sante", codes=["D247"], base="pop", r=[3, 12, 20], kw="ergothérapie"),
    dict(id="pharmacie", nom="Pharmacie", un="une pharmacie", sg="pharmacie", pl="pharmacies", cat="sante",
         codes=["D307"], base="pop", r=[0.8, 3, 8],
         note=("La création d'officine est encadrée (licence de l'ARS selon des seuils de population, "
               "transferts et regroupements) : cette analyse sert surtout à évaluer une reprise ou un transfert."),
         kw="officine pharmacien"),
    # ---------------- Bâtiment ----------------
    dict(id="macon", nom="Maçon", un="une entreprise de maçonnerie", sg="maçon", pl="maçons", cat="batiment",
         codes=["A401"], base="log", r=[5, 12, 20], ind=["entreprise-generale-batiment"], note=NOTE_BAT,
         kw="maçonnerie gros œuvre"),
    dict(id="platrier-peintre", nom="Plâtrier, peintre", un="une entreprise de plâtrerie-peinture", sg="plâtrier-peintre",
         pl="plâtriers et peintres", cat="batiment", codes=["A402"], base="log", r=[5, 12, 20],
         ind=["entreprise-generale-batiment"], note=NOTE_BAT, kw="peinture plâtrerie plaquiste"),
    dict(id="menuisier", nom="Menuisier, charpentier, serrurier", un="une entreprise de menuiserie",
         sg="menuisier, charpentier ou serrurier", pl="menuisiers, charpentiers et serruriers", cat="batiment",
         codes=["A403"], base="log", r=[5, 12, 20], ind=["entreprise-generale-batiment"], note=NOTE_BAT,
         kw="menuiserie charpente serrurerie"),
    dict(id="plombier-chauffagiste", nom="Plombier, couvreur, chauffagiste", un="une entreprise de plomberie-chauffage",
         sg="plombier, couvreur ou chauffagiste", pl="plombiers, couvreurs et chauffagistes", cat="batiment",
         codes=["A404"], base="log", r=[5, 12, 20], ind=["entreprise-generale-batiment"], note=NOTE_BAT,
         kw="plomberie chauffage couverture toiture"),
    dict(id="electricien", nom="Électricien", un="une entreprise d'électricité", sg="électricien", pl="électriciens",
         cat="batiment", codes=["A405"], base="log", r=[5, 12, 20], ind=["entreprise-generale-batiment"],
         note=NOTE_BAT, kw="électricité"),
    dict(id="entreprise-generale-batiment", nom="Entreprise générale du bâtiment", un="une entreprise générale du bâtiment",
         sg="entreprise générale du bâtiment", pl="entreprises générales du bâtiment", cat="batiment",
         codes=["A406"], base="log", r=[5, 12, 20], note=NOTE_BAT, kw="rénovation tous corps d'état"),
]


def dens_class(dens7):
    """Classe de rayon à partir de la grille de densité à 7 niveaux."""
    d = int(dens7)
    if d == 1:
        return 0
    if d in (2, 3, 4):
        return 1
    return 2


DENS7_LABELS = {
    1: "grands centres urbains",
    2: "centres urbains intermédiaires",
    3: "ceintures urbaines",
    4: "petites villes",
    5: "bourgs ruraux",
    6: "communes rurales à habitat dispersé",
    7: "communes rurales à habitat très dispersé",
}


def check():
    ids = [t["id"] for t in TRADES]
    assert len(ids) == len(set(ids)), "identifiants en double"
    for t in TRADES:
        for r in t["r"]:
            assert r in RADII_MENU, (t["id"], r)
        assert t["base"] in BASES, t["id"]
        assert t["cat"] in CATEGORIES, t["id"]
        for x in t.get("ind", []) + t.get("cpl", []):
            assert x in ids or x in AUX, (t["id"], x)
    return True


if __name__ == "__main__":
    check()
    print(len(TRADES), "métiers OK")
