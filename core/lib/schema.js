'use strict';
/* LocalBusiness structured data (schema.org JSON-LD).
   The type list is the LocalBusiness subtypes checked on schema.org on
   2026-12-08: the direct subtypes, plus the subtypes of FoodEstablishment and
   Store. A trade that needs another type sets "schemaTypeSource" in trade.json
   to the schema.org page for that type, after checking it exists. Ratings and
   reviews are never added: the site must not show or claim any it can't prove. */
const HOURS = require('./hours');
const { nationalDigits } = require('./validate');

const TYPES = new Set(('LocalBusiness AnimalShelter ArchiveOrganization AutomotiveBusiness ChildCare Dentist ' +
  'DryCleaningOrLaundry EmergencyService EmploymentAgency EntertainmentBusiness FinancialService FoodEstablishment ' +
  'GovernmentOffice HealthAndBeautyBusiness HomeAndConstructionBusiness InternetCafe LegalService Library ' +
  'LodgingBusiness MedicalBusiness ProfessionalService RadioStation RealEstateAgent RecyclingCenter SelfStorage ' +
  'ShoppingCenter SportsActivityLocation Store TelevisionStation TouristInformationCenter TravelAgency ' +
  'Bakery BarOrPub Brewery CafeOrCoffeeShop Distillery FastFoodRestaurant IceCreamShop Restaurant Winery ' +
  'AutoPartsStore BikeStore BookStore ClothingStore ComputerStore ConvenienceStore DepartmentStore ElectronicsStore ' +
  'Florist FurnitureStore GardenStore GroceryStore HardwareStore HobbyShop HomeGoodsStore JewelryStore LiquorStore ' +
  'MensClothingStore MobilePhoneStore MovieRentalStore MusicStore OfficeEquipmentStore OutletStore PawnShop PetStore ' +
  'ShoeStore SportingGoodsStore TireShop ToyStore WholesaleStore').split(' '));

function checkType(trade) {
  const t = trade.schemaType;
  if (!t || !/^[A-Za-z]+$/.test(t)) return ['trade.json schemaType is missing'];
  if (TYPES.has(t)) return [];
  if (trade.schemaTypeSource === 'https://schema.org/' + t) return [];
  return ['schemaType "' + t + '" is not in the checked list. Check https://schema.org/' + t + ' exists and is a LocalBusiness type, then set "schemaTypeSource": "https://schema.org/' + t + '" in trade.json'];
}

function e164(phone) {
  return '+44' + nationalDigits(phone).slice(1);
}

function build(shop, trade, photoUrls) {
  const data = { '@context': 'https://schema.org', '@type': trade.schemaType, name: shop.name, description: shop.description };
  if (shop.url) data.url = shop.url;
  if (shop.legal && shop.legal.name) data.legalName = shop.legal.name;
  if (shop.phone) data.telephone = e164(shop.phone);
  if (shop.email) data.email = shop.email;
  const a = shop.address || {};
  if (a.line1) {
    data.address = {
      '@type': 'PostalAddress',
      streetAddress: [a.line1, a.line2].filter(Boolean).join(', '),
      addressLocality: a.town,
      postalCode: a.postcode,
      addressCountry: 'GB'
    };
  }
  if (shop.hours) {
    const h = HOURS.schema(shop.hours, shop.hoursExceptions);
    data.openingHoursSpecification = h.openingHoursSpecification;
    if (h.specialOpeningHoursSpecification.length) data.specialOpeningHoursSpecification = h.specialOpeningHoursSpecification;
  }
  if (shop.url && photoUrls.length) data.image = photoUrls.map((p) => new URL(p, shop.url.endsWith('/') ? shop.url : shop.url + '/').href);
  return data;
}

module.exports = { build, checkType, e164, TYPES };
