/**
 * What each table an ingest writes points at, and what creates a row that is
 * missing. `helpers/references.ts` uses it to fill in what a write depends on;
 * `tests/referenceMap.test.ts` fails when it no longer matches the foreign keys
 * in schema.prisma.
 */

/**
 * Table → foreign key column → the table it points at. A trailing `?` marks a
 * nullable column: a row can be written without it and completed later.
 */
export const REFERENCES: Record<string, Record<string, string>> = {
  Character: {
    bloodlineId: "Bloodline",
    corporationId: "Corporation",
    factionId: "Faction?",
    raceId: "Race",
    ancestryId: "Ancestry?",
  },
  MarketGroup: { parentMarketGroupId: "MarketGroup?", iconId: "Icon?" },
  Category: { iconId: "Icon?" },
  Group: { categoryId: "Category", iconId: "Icon?" },
  Type: {
    graphicId: "Graphic?",
    groupId: "Group",
    iconId: "Icon?",
    marketGroupId: "MarketGroup?",
    variationParentTypeId: "Type?",
    shipTreeGroupId: "ShipTreeGroup?",
    raceId: "Race?",
    metaGroupId: "MetaGroup?",
    factionId: "Faction?",
  },
  TypeAttribute: { typeId: "Type", attributeId: "DogmaAttribute" },
  TypeEffect: { typeId: "Type", effectId: "DogmaEffect" },
  Graphic: { sofMaterialSetId: "GraphicMaterialSet?" },
  DogmaAttribute: {
    maxAttributeId: "DogmaAttribute?",
    minAttributeId: "DogmaAttribute?",
    chargeRechargeTimeId: "DogmaAttribute?",
    attributeCategoryId: "DogmaAttributeCategory?",
    iconId: "Icon?",
    unitId: "DogmaUnit?",
  },
  DogmaEffect: {
    dischargeAttributeId: "DogmaAttribute?",
    durationAttributeId: "DogmaAttribute?",
    effectCategoryId: "DogmaEffectCategory?",
    falloffAttributeId: "DogmaAttribute?",
    iconId: "Icon?",
    rangeAttributeId: "DogmaAttribute?",
    trackingSpeedAttributeId: "DogmaAttribute?",
    resistanceAttributeId: "DogmaAttribute?",
    npcActivationChanceAttributeId: "DogmaAttribute?",
    fittingUsageChanceAttributeId: "DogmaAttribute?",
    npcUsageChanceAttributeId: "DogmaAttribute?",
  },
  DogmaEffectModifier: {
    effectId: "DogmaEffect",
    targetEffectId: "DogmaEffect?",
    modifiedAttributeId: "DogmaAttribute?",
    modifyingAttributeId: "DogmaAttribute?",
    groupId: "Group?",
    skillTypeId: "Type?",
  },
  Faction: {
    militiaCorporationId: "Corporation?",
    corporationId: "Corporation?",
    solarSystemId: "SolarSystem?",
    iconId: "Icon?",
  },
  Corporation: {
    allianceId: "Alliance?",
    ceoId: "Character?",
    creatorId: "Character?",
    factionId: "Faction?",
    enlistedFactionId: "Faction?",
    homeStationId: "Station?",
    mainActivityId: "CorporationActivity?",
    secondaryActivityId: "CorporationActivity?",
    enemyId: "Corporation?",
    friendId: "Corporation?",
    solarSystemId: "SolarSystem?",
    raceId: "Race?",
    iconId: "Icon?",
  },
  Station: {
    solarSystemId: "SolarSystem?",
    typeId: "Type",
    ownerId: "Corporation?",
    raceId: "Race?",
    operationId: "StationOperation?",
  },
  Race: { factionId: "Faction?", shipTypeId: "Type?", iconId: "Icon?" },
  Region: { nebulaGraphicId: "Graphic?", factionId: "Faction?" },
  Constellation: { regionId: "Region", factionId: "Faction?" },
  SolarSystem: {
    constellationId: "Constellation",
    starId: "Star?",
    factionId: "Faction?",
  },
  SolarSystemSovereignty: {
    solarSystemId: "SolarSystem",
    factionId: "Faction?",
    allianceId: "Alliance?",
    corporationId: "Corporation?",
  },
  SolarSystemSovereigntyPeriod: {
    solarSystemId: "SolarSystem",
    allianceId: "Alliance?",
    corporationId: "Corporation?",
    factionId: "Faction?",
  },
  Star: { solarSystemId: "SolarSystem", typeId: "Type" },
  Stargate: {
    solarSystemId: "SolarSystem",
    destinationStargateId: "Stargate?",
    typeId: "Type",
  },
  Planet: { solarSystemId: "SolarSystem", typeId: "Type" },
  Moon: { planetId: "Planet", typeId: "Type?" },
  AsteroidBelt: {
    planetId: "Planet",
    typeId: "Type?",
    solarSystemId: "SolarSystem?",
  },
  Ancestry: { iconId: "Icon?", bloodlineId: "Bloodline" },
  Bloodline: {
    corporationId: "Corporation",
    shipTypeId: "Type?",
    raceId: "Race",
    iconId: "Icon?",
  },
  Agent: {
    characterId: "Character",
    agentTypeId: "AgentType",
    agentDivisionId: "NpcCorporationDivision",
    stationId: "Station",
    schoolId: "School?",
  },
  AgentInSpace: {
    characterId: "Agent",
    dungeonId: "Dungeon",
    solarSystemId: "SolarSystem",
    typeId: "Type",
  },
  Incursion: {
    constellationId: "Constellation",
    factionId: "Faction",
    stagingSolarSystemId: "SolarSystem?",
    stagingSovereigntyAllianceId: "Alliance?",
    stagingSovereigntyFactionId: "Faction?",
  },
  IncursionSolarSystem: { solarSystemId: "SolarSystem" },
  IncursionEvent: {
    previousStagingSolarSystemId: "SolarSystem?",
    stagingSolarSystemId: "SolarSystem?",
    solarSystemId: "SolarSystem?",
  },
  InsurancePrice: { typeId: "Type" },
  Blueprint: { blueprintTypeId: "Type" },
  BlueprintActivity: { blueprintTypeId: "Blueprint" },
  BlueprintMaterial: { materialTypeId: "Type" },
  BlueprintProduct: { productTypeId: "Type" },
  BlueprintSkill: { skillTypeId: "Type" },
  MetaGroup: { iconId: "Icon?" },
  TypeMaterial: { typeId: "Type", materialTypeId: "Type" },
  ContrabandType: { typeId: "Type", factionId: "Faction" },
  Certificate: { groupId: "Group" },
  CertificateSkill: { certificateId: "Certificate", skillTypeId: "Type" },
  CertificateRecommendation: { certificateId: "Certificate", typeId: "Type" },
  Mastery: { typeId: "Type", certificateId: "Certificate" },
  SkinMaterial: { materialSetId: "GraphicMaterialSet" },
  Skin: { skinMaterialId: "SkinMaterial" },
  SkinType: { skinId: "Skin", typeId: "Type" },
  SkinLicense: { skinId: "Skin" },
  TypeListEntry: { typeListId: "TypeList" },
  MercenaryTacticalOperation: { dungeonId: "Dungeon" },
  CompressibleType: { typeId: "Type", compressedTypeId: "Type" },
  CharacterAttribute: { iconId: "Icon?" },
  Landmark: { iconId: "Icon?", locationId: "SolarSystem?" },
  MapSecondarySun: {
    solarSystemId: "SolarSystem",
    typeId: "Type",
    effectBeaconTypeId: "Type",
  },
  SovereigntyUpgrade: { typeId: "Type", fuelTypeId: "Type?" },
  PlanetResource: { reagentTypeId: "Type?" },
  TypeBonus: { typeId: "Type", iconId: "Icon?" },
  TypeBonusLine: { typeId: "TypeBonus", unitId: "DogmaUnit?" },
  ControlTowerResource: {
    controlTowerTypeId: "Type",
    resourceTypeId: "Type",
    factionId: "Faction?",
  },
  DynamicItemAttribute: { mutaplasmidTypeId: "Type" },
  DynamicItemAttributeRange: {
    mutaplasmidTypeId: "DynamicItemAttribute",
    attributeId: "DogmaAttribute",
  },
  DynamicItemAttributeMapping: {
    mutaplasmidTypeId: "DynamicItemAttribute",
    resultingTypeId: "Type",
    applicableTypeId: "Type",
  },
  DbuffModifier: {
    dbuffCollectionId: "DbuffCollection",
    dogmaAttributeId: "DogmaAttribute",
    groupId: "Group?",
    skillId: "Type?",
  },
  PlanetSchematicType: { planetSchematicId: "PlanetSchematic", typeId: "Type" },
  PlanetSchematicPin: {
    planetSchematicId: "PlanetSchematic",
    pinTypeId: "Type",
  },
  Dungeon: { archetypeId: "Archetype?", factionId: "Faction?" },
  DungeonAllowedShip: { dungeonId: "Dungeon", typeListId: "TypeList" },
  CloneGradeSkill: { cloneGradeId: "CloneGrade", skillTypeId: "Type" },
  StationOperation: { activityId: "CorporationActivity" },
  StationOperationService: {
    stationOperationId: "StationOperation",
    serviceId: "StationService",
  },
  StationOperationStationType: {
    stationOperationId: "StationOperation",
    raceId: "Race",
    stationTypeId: "Type",
  },
  Mission: {
    factionId: "Faction?",
    corporationId: "Corporation?",
    agentTypeId: "AgentType?",
    initialAgentGiftTypeId: "Type?",
    killDungeonId: "Dungeon?",
    killObjectiveTypeId: "Type?",
    killDropItemInMissionContainerTypeId: "Type?",
    courierObjectiveTypeId: "Type?",
    rewardTypeId: "Type?",
    bonusRewardTypeId: "Type?",
  },
  MissionMessage: { missionId: "Mission" },
  MissionExtraStanding: { missionId: "Mission", factionId: "Faction" },
  EpicArc: { factionId: "Faction?", iconId: "Icon?" },
  EpicArcMission: {
    epicArcId: "EpicArc",
    missionId: "Mission",
    agentId: "Agent?",
    failMissionId: "Mission?",
  },
  EpicArcMissionNext: { nextMissionId: "Mission" },
  ShipTreeFaction: { factionId: "Faction" },
  ShipTreeFactionElement: {
    factionId: "ShipTreeFaction",
    shipTreeElementId: "ShipTreeElement",
  },
  ShipTreeGroupElement: {
    shipTreeGroupId: "ShipTreeGroup",
    shipTreeElementId: "ShipTreeElement",
  },
  ShipTreeGroupPreReqSkill: {
    shipTreeGroupId: "ShipTreeGroup",
    factionId: "Faction",
    skillTypeId: "Type",
  },
  TypeElement: { typeId: "Type", shipTreeElementId: "ShipTreeElement" },
  MilitaryCampaign: { issuerFactionId: "Faction?" },
  MilitaryCampaignAnnotation: { militaryCampaignId: "MilitaryCampaign" },
  MilitaryCampaignObjective: {
    militaryCampaignId: "MilitaryCampaign",
    presentingCharacterId: "Character?",
    issuerCorporationId: "Corporation?",
    iskIssuerCorporationId: "Corporation?",
    lpIssuerCorporationId: "Corporation?",
    standingIssuerFactionId: "Faction?",
    requiredEnlistmentWithFactionId: "Faction?",
  },
  MilitaryCampaignObjectiveTag: {
    militaryCampaignObjectiveId: "MilitaryCampaignObjective",
  },
  MilitaryCampaignObjectiveParameter: {
    militaryCampaignObjectiveId: "MilitaryCampaignObjective",
  },
  SkinrComponentPointValue: {
    skinrComponentCategoryId: "SkinrComponentCategory",
    skinrComponentRarityId: "SkinrComponentRarity",
  },
  SkinrComponent: {
    skinrComponentCategoryId: "SkinrComponentCategory",
    skinrComponentRarityId: "SkinrComponentRarity",
    sequenceBinderItemTypeId: "Type?",
  },
  SkinrComponentType: { skinrComponentId: "SkinrComponent", typeId: "Type" },
  SkinrSlot: { skinrSlotCategoryId: "SkinrSlotCategory?" },
  SkinrSlotAllowedCategory: {
    skinrSlotId: "SkinrSlot",
    skinrComponentCategoryId: "SkinrComponentCategory",
  },
  SkinrSlotConfigurationSlot: {
    skinrSlotConfigurationId: "SkinrSlotConfiguration",
    skinrSlotId: "SkinrSlot",
  },
  SkinrSlotConfigurationShip: {
    skinrSlotConfigurationId: "SkinrSlotConfiguration",
    typeId: "Type",
  },
  SkinrTierThreshold: { shipTreeGroupId: "ShipTreeGroup" },
  NpcCorporationAllowedRace: { corporationId: "Corporation", raceId: "Race" },
  NpcCorporationLpOfferTable: { corporationId: "Corporation" },
  NpcCorporationDivisionSlot: {
    corporationId: "Corporation",
    npcCorporationDivisionId: "NpcCorporationDivision",
    leaderId: "Character?",
  },
  NpcCorporationInvestor: {
    corporationId: "Corporation",
    investorCorporationId: "Corporation",
  },
  NpcCorporationTrade: { corporationId: "Corporation", typeId: "Type" },
  NpcCorporationExchangeRate: {
    corporationId: "Corporation",
    otherCorporationId: "Corporation",
  },
  FactionMemberRace: { factionId: "Faction", raceId: "Race" },
  SolarSystemDisallowedAnchorCategory: {
    solarSystemId: "SolarSystem",
    categoryId: "Category",
  },
  SolarSystemDisallowedAnchorGroup: {
    solarSystemId: "SolarSystem",
    groupId: "Group",
  },
  CorporationRoleGroupMember: {
    corporationRoleId: "CorporationRole",
    corporationRoleGroupId: "CorporationRoleGroup",
  },
  ExpertSystem: { typeId: "Type" },
  ExpertSystemSkill: { typeId: "ExpertSystem", skillTypeId: "Type" },
  ExpertSystemShip: { typeId: "ExpertSystem", shipTypeId: "Type" },
  FighterAbility: { iconId: "Icon", turretGraphicId: "Graphic?" },
  TypeFighterAbility: { typeId: "Type", fighterAbilityId: "FighterAbility" },
  IndustryAssemblyLine: { industryActivityId: "IndustryActivity" },
  IndustryAssemblyLineGroup: {
    industryAssemblyLineId: "IndustryAssemblyLine",
    groupId: "Group",
  },
  IndustryAssemblyLineCategory: {
    industryAssemblyLineId: "IndustryAssemblyLine",
    categoryId: "Category",
  },
  IndustryAssemblyLineTypeList: {
    industryAssemblyLineId: "IndustryAssemblyLine",
    typeListId: "TypeList",
  },
  IndustryInstallationAssemblyLine: {
    typeId: "Type",
    industryAssemblyLineId: "IndustryAssemblyLine",
  },
  IndustryModifierSource: {
    typeId: "Type",
    dogmaAttributeId: "DogmaAttribute",
  },
  IndustryTargetFilterGroup: {
    industryTargetFilterId: "IndustryTargetFilter",
    groupId: "Group",
  },
  IndustryTargetFilterCategory: {
    industryTargetFilterId: "IndustryTargetFilter",
    categoryId: "Category",
  },
  LinkWithShip: { typeId: "Type", linkableShipTypeListId: "TypeList" },
  LinkWithShipDbuff: {
    typeId: "LinkWithShip",
    dbuffCollectionId: "DbuffCollection",
  },
  MetenoxMoonDrill: { typeId: "Type" },
  ProximityTrap: { typeId: "Type", triggerFilterTypeListId: "TypeList" },
  ProximityTrapDbuff: {
    typeId: "ProximityTrap",
    dbuffCollectionId: "DbuffCollection",
  },
  AppliedProximityEffect: { typeId: "Type" },
  AppliedProximityEffectDbuff: {
    typeId: "AppliedProximityEffect",
    dbuffCollectionId: "DbuffCollection",
  },
  SchoolMap: { schoolId: "School", solarSystemId: "SolarSystem" },
  School: { corporationId: "Corporation", raceId: "Race", iconId: "Icon?" },
  SchoolCareerAgent: { schoolId: "School", agentId: "Agent" },
  SchoolStartingStation: { schoolId: "School", stationId: "Station" },
  SkillPlan: {
    factionId: "Faction?",
    npcCorporationDivisionId: "NpcCorporationDivision?",
  },
  SkillPlanSkill: { skillPlanId: "SkillPlan", skillTypeId: "Type" },
  SkillPlanMilestone: { skillPlanId: "SkillPlan", typeId: "Type" },
  SkinrFactionSlotMaterial: {
    factionId: "Faction",
    skinrSlotId: "SkinrSlot",
    skinMaterialId: "SkinMaterial",
  },
  StationStandingsRestriction: {
    factionId: "Faction",
    stationServiceId: "StationService",
  },
  SystemDbuffEmitter: { typeId: "Type" },
  SystemDbuffEmitterDbuff: {
    typeId: "SystemDbuffEmitter",
    dbuffCollectionId: "DbuffCollection",
  },
  SystemWideEffect: {
    typeId: "Type",
    eligibleTypeListId: "TypeList?",
    environmentTypeId: "Type?",
  },
  SystemWideEffectDbuff: {
    typeId: "SystemWideEffect",
    dbuffCollectionId: "DbuffCollection",
  },
  GraphicSofLayout: { graphicId: "Graphic" },
  RaceSkill: { raceId: "Race", skillTypeId: "Type" },
  NpcCharacterSkill: { characterId: "Character", typeId: "Type" },
};

export interface ReferenceTarget {
  /** The referenced (primary key) column. */
  idField: string;
  /**
   * The job that fills the whole table, or, for what only ESI knows, the
   * `createCorpAndItsRefRecords` argument that creates single rows.
   */
  filledBy:
    | { job: string }
    | {
        esi:
          | "missingAllianceIds"
          | "missingCharacterIds"
          | "missingCorporationIds";
      };
}

/** Every table REFERENCES points at. */
const REFERENCE_TARGETS: Record<string, ReferenceTarget> = {
  Agent: { idField: "characterId", filledBy: { job: "scrape-sde-agents" } },
  AgentType: {
    idField: "agentTypeId",
    filledBy: { job: "ingest-sde-agent-types" },
  },
  Alliance: { idField: "allianceId", filledBy: { esi: "missingAllianceIds" } },
  Ancestry: {
    idField: "ancestryId",
    filledBy: { job: "ingest-sde-ancestries" },
  },
  AppliedProximityEffect: {
    idField: "typeId",
    filledBy: { job: "ingest-sde-applied-proximity-effects" },
  },
  Archetype: {
    idField: "archetypeId",
    filledBy: { job: "ingest-sde-archetypes" },
  },
  Bloodline: {
    idField: "bloodlineId",
    filledBy: { job: "ingest-sde-bloodlines" },
  },
  Blueprint: {
    idField: "blueprintTypeId",
    filledBy: { job: "ingest-sde-blueprints" },
  },
  Category: {
    idField: "categoryId",
    filledBy: { job: "ingest-sde-categories" },
  },
  Certificate: {
    idField: "certificateId",
    filledBy: { job: "ingest-sde-certificates" },
  },
  Character: {
    idField: "characterId",
    filledBy: { esi: "missingCharacterIds" },
  },
  CloneGrade: {
    idField: "cloneGradeId",
    filledBy: { job: "ingest-sde-clone-grades" },
  },
  Constellation: {
    idField: "constellationId",
    filledBy: { job: "ingest-sde-constellations" },
  },
  Corporation: {
    idField: "corporationId",
    filledBy: { esi: "missingCorporationIds" },
  },
  CorporationActivity: {
    idField: "corporationActivityId",
    filledBy: { job: "ingest-sde-corporation-activities" },
  },
  CorporationRole: {
    idField: "corporationRoleId",
    filledBy: { job: "ingest-sde-corporation-roles" },
  },
  CorporationRoleGroup: {
    idField: "corporationRoleGroupId",
    filledBy: { job: "ingest-sde-corporation-role-groups" },
  },
  DbuffCollection: {
    idField: "dbuffCollectionId",
    filledBy: { job: "ingest-sde-dbuff-collections" },
  },
  DogmaAttribute: {
    idField: "attributeId",
    filledBy: { job: "ingest-sde-dogma-attributes" },
  },
  DogmaAttributeCategory: {
    idField: "attributeCategoryId",
    filledBy: { job: "ingest-sde-dogma-attribute-categories" },
  },
  DogmaEffect: {
    idField: "effectId",
    filledBy: { job: "ingest-sde-dogma-effects" },
  },
  DogmaEffectCategory: {
    idField: "effectCategoryId",
    filledBy: { job: "scrape-hoboleaks-dogma-effect-categories" },
  },
  DogmaUnit: { idField: "unitId", filledBy: { job: "ingest-sde-dogma-units" } },
  Dungeon: { idField: "dungeonId", filledBy: { job: "ingest-sde-dungeons" } },
  DynamicItemAttribute: {
    idField: "mutaplasmidTypeId",
    filledBy: { job: "ingest-sde-dynamic-item-attributes" },
  },
  EpicArc: { idField: "epicArcId", filledBy: { job: "ingest-sde-epic-arcs" } },
  ExpertSystem: {
    idField: "typeId",
    filledBy: { job: "ingest-sde-expert-systems" },
  },
  Faction: { idField: "factionId", filledBy: { job: "ingest-sde-factions" } },
  FighterAbility: {
    idField: "fighterAbilityId",
    filledBy: { job: "ingest-sde-fighter-abilities" },
  },
  Graphic: { idField: "graphicId", filledBy: { job: "ingest-sde-graphics" } },
  GraphicMaterialSet: {
    idField: "materialSetId",
    filledBy: { job: "ingest-sde-graphic-material-sets" },
  },
  Group: { idField: "groupId", filledBy: { job: "ingest-sde-groups" } },
  Icon: { idField: "iconId", filledBy: { job: "ingest-sde-icons" } },
  IndustryActivity: {
    idField: "industryActivityId",
    filledBy: { job: "ingest-sde-industry-activities" },
  },
  IndustryAssemblyLine: {
    idField: "industryAssemblyLineId",
    filledBy: { job: "ingest-sde-industry-assembly-lines" },
  },
  IndustryTargetFilter: {
    idField: "industryTargetFilterId",
    filledBy: { job: "ingest-sde-industry-target-filters" },
  },
  LinkWithShip: {
    idField: "typeId",
    filledBy: { job: "ingest-sde-link-with-ship" },
  },
  MarketGroup: {
    idField: "marketGroupId",
    filledBy: { job: "ingest-sde-market-groups" },
  },
  MetaGroup: {
    idField: "metaGroupId",
    filledBy: { job: "ingest-sde-meta-groups" },
  },
  MilitaryCampaign: {
    idField: "militaryCampaignId",
    filledBy: { job: "ingest-sde-military-campaigns" },
  },
  MilitaryCampaignObjective: {
    idField: "militaryCampaignObjectiveId",
    filledBy: { job: "ingest-sde-military-campaign-objectives" },
  },
  Mission: { idField: "missionId", filledBy: { job: "ingest-sde-missions" } },
  NpcCorporationDivision: {
    idField: "npcCorporationDivisionId",
    filledBy: { job: "ingest-sde-npc-corporation-divisions" },
  },
  Planet: { idField: "planetId", filledBy: { job: "ingest-sde-planets" } },
  PlanetSchematic: {
    idField: "planetSchematicId",
    filledBy: { job: "ingest-sde-planet-schematics" },
  },
  ProximityTrap: {
    idField: "typeId",
    filledBy: { job: "ingest-sde-proximity-trap" },
  },
  Race: { idField: "raceId", filledBy: { job: "ingest-sde-races" } },
  Region: { idField: "regionId", filledBy: { job: "ingest-sde-regions" } },
  School: { idField: "schoolId", filledBy: { job: "ingest-sde-schools" } },
  ShipTreeElement: {
    idField: "shipTreeElementId",
    filledBy: { job: "ingest-sde-ship-tree-elements" },
  },
  ShipTreeFaction: {
    idField: "factionId",
    filledBy: { job: "ingest-sde-ship-tree-factions" },
  },
  ShipTreeGroup: {
    idField: "shipTreeGroupId",
    filledBy: { job: "ingest-sde-ship-tree-groups" },
  },
  SkillPlan: {
    idField: "skillPlanId",
    filledBy: { job: "ingest-sde-skill-plans" },
  },
  Skin: { idField: "skinId", filledBy: { job: "ingest-sde-skins" } },
  SkinMaterial: {
    idField: "skinMaterialId",
    filledBy: { job: "ingest-sde-skin-materials" },
  },
  SkinrComponent: {
    idField: "skinrComponentId",
    filledBy: { job: "ingest-sde-skinr-components" },
  },
  SkinrComponentCategory: {
    idField: "skinrComponentCategoryId",
    filledBy: { job: "ingest-sde-skinr-component-categories" },
  },
  SkinrComponentRarity: {
    idField: "skinrComponentRarityId",
    filledBy: { job: "ingest-sde-skinr-component-rarities" },
  },
  SkinrSlot: {
    idField: "skinrSlotId",
    filledBy: { job: "ingest-sde-skinr-slots" },
  },
  SkinrSlotCategory: {
    idField: "skinrSlotCategoryId",
    filledBy: { job: "ingest-sde-skinr-slot-categories" },
  },
  SkinrSlotConfiguration: {
    idField: "skinrSlotConfigurationId",
    filledBy: { job: "ingest-sde-skinr-slot-configurations" },
  },
  SolarSystem: {
    idField: "solarSystemId",
    filledBy: { job: "ingest-sde-solar-systems" },
  },
  Star: { idField: "starId", filledBy: { job: "ingest-sde-stars" } },
  Stargate: {
    idField: "stargateId",
    filledBy: { job: "ingest-sde-stargates" },
  },
  Station: { idField: "stationId", filledBy: { job: "ingest-sde-stations" } },
  StationOperation: {
    idField: "stationOperationId",
    filledBy: { job: "ingest-sde-station-operations" },
  },
  StationService: {
    idField: "stationServiceId",
    filledBy: { job: "ingest-sde-station-services" },
  },
  SystemDbuffEmitter: {
    idField: "typeId",
    filledBy: { job: "ingest-sde-system-dbuff-emitters" },
  },
  SystemWideEffect: {
    idField: "typeId",
    filledBy: { job: "ingest-sde-system-wide-effects" },
  },
  Type: { idField: "typeId", filledBy: { job: "ingest-sde-types" } },
  TypeBonus: { idField: "typeId", filledBy: { job: "ingest-sde-type-bonus" } },
  TypeList: {
    idField: "typeListId",
    filledBy: { job: "ingest-sde-type-lists" },
  },
};

/** How the rows of a table REFERENCES points at are found and created. */
export function referenceTarget(table: string): ReferenceTarget {
  const target = REFERENCE_TARGETS[table];
  if (!target) throw new Error(`Nothing is known to fill ${table}`);
  return target;
}
